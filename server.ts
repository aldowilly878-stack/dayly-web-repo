import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

// Ensure data directory exists and DB is initialized
const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

interface UserRecord {
  id: string;
  username: string;
  passwordHash: string; // Storing plain text password for simple login, called passwordHash for design consistency
  fullName?: string;
  email?: string;
  bio?: string;
  avatar?: string;
  joinDate?: string;
  theme?: "light" | "dark";
  language?: "id" | "en";
  focusTarget?: number;
}

interface ActivityRecord {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  startTime: string;
  endTime: string;
  isCompleted: boolean;
  createdAt: string;
}

interface DatabaseSchema {
  users: UserRecord[];
  activities: ActivityRecord[];
}

function initDatabase() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(DB_FILE)) {
    const initialDB: DatabaseSchema = {
      users: [
        {
          id: "user-1",
          username: "satriopratama",
          passwordHash: "password123",
          fullName: "Satrio Pratama",
          email: "satrio.pratama@dayly.com",
          bio: "Sangat bersemangat menjaga keseimbangan hidup sehat dan produktivitas harian.",
          avatar: "avatar-3",
          joinDate: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString(), // 30 days ago
          theme: "dark",
          language: "id",
          focusTarget: 4,
        },
      ],
      activities: [
        {
          id: "act-1",
          userId: "user-1",
          title: "Olahraga Pagi (Jogging)",
          description: "Berlari santai di taman kompleks selama 30 menit untuk menjaga kebugaran fisik.",
          category: "Kesehatan",
          priority: "Tinggi",
          startTime: "06:00",
          endTime: "06:45",
          isCompleted: true,
          createdAt: new Date(Date.now() - 3 * 3600000).toISOString(),
        },
        {
          id: "act-2",
          userId: "user-1",
          title: "Evaluasi Mingguan Tim Projek",
          description: "Melakukan sync mingguan via Zoom terkait progres pengembangan fitur aplikasi baru.",
          category: "Pekerjaan",
          priority: "Tinggi",
          startTime: "09:00",
          endTime: "10:30",
          isCompleted: false,
          createdAt: new Date(Date.now() - 2 * 3600000).toISOString(),
        },
        {
          id: "act-3",
          userId: "user-1",
          title: "Membaca Dokumentasi TypeScript & Tailwind CSS",
          description: "Mempelajari integrasi terbaru, utility types, dan kustomisasi konfigurasi @import.",
          category: "Belajar",
          priority: "Sedang",
          startTime: "13:30",
          endTime: "15:00",
          isCompleted: false,
          createdAt: new Date(Date.now() - 3600000).toISOString(),
        },
        {
          id: "act-4",
          userId: "user-1",
          title: "Membersihkan Meja Kerja & Kamar",
          description: "Merapikan kabel, menyapu lantai, dan membuang sampah sisa pekerjaan.",
          category: "Rumah",
          priority: "Rendah",
          startTime: "17:00",
          endTime: "17:30",
          isCompleted: false,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initialDB, null, 2), "utf8");
  }
}

// Read and write operations helper for JSON database
function readDatabase(): DatabaseSchema {
  try {
    initDatabase();
    const data = fs.readFileSync(DB_FILE, "utf8");
    return JSON.parse(data);
  } catch (error) {
    console.error("Error reading database:", error);
    return { users: [], activities: [] };
  }
}

function writeDatabase(db: DatabaseSchema) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
  } catch (error) {
    console.error("Error writing database:", error);
  }
}

// Lazy initialization of Gemini API Client
let aiClient: GoogleGenAI | null = null;
function getAIClient() {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      aiClient = new GoogleGenAI({ apiKey });
    }
  }
  return aiClient;
}

async function startServer() {
  initDatabase();
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Simple token storage (in-memory simulation for session validity)
  const activeSessions = new Map<string, { userId: string; username: string }>();

  // Simple authentication middleware
  const authMiddleware = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ success: false, message: "Akses ditolak. Token tidak disediakan." });
    }
    const token = authHeader.split(" ")[1];
    const session = activeSessions.get(token);
    if (!session) {
      return res.status(401).json({ success: false, message: "Sesi kedaluwarsa atau tidak valid." });
    }
    (req as any).user = session;
    next();
  };

  // --- API ROUTES ---

  // Auth: Register
  app.post("/api/auth/register", (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, message: "Username dan password wajib diisi." });
    }

    const db = readDatabase();
    const cleanUsername = username.trim().toLowerCase();
    const userExists = db.users.some(u => u.username === cleanUsername);

    if (userExists) {
      return res.status(400).json({ success: false, message: "Username sudah terdaftar." });
    }

    const newUser: UserRecord = {
      id: "user-" + Math.random().toString(36).substr(2, 9),
      username: cleanUsername,
      passwordHash: password, // Simple plain text for this demo database
      fullName: "",
      email: "",
      bio: "",
      avatar: "avatar-1",
      joinDate: new Date().toISOString(),
      theme: "dark",
      language: "id",
      focusTarget: 4,
    };

    db.users.push(newUser);
    writeDatabase(db);

    res.status(201).json({ success: true, message: "Registrasi berhasil! Silakan masuk." });
  });

  // Auth: Login
  app.post("/api/auth/login", (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, message: "Username dan password wajib diisi." });
    }

    const db = readDatabase();
    const cleanUsername = username.trim().toLowerCase();
    const user = db.users.find(u => u.username === cleanUsername && u.passwordHash === password);

    if (!user) {
      return res.status(401).json({ success: false, message: "Username atau password salah." });
    }

    // Generate simple token
    const token = "tok-" + Math.random().toString(36).substr(2, 15) + Math.random().toString(36).substr(2, 15);
    activeSessions.set(token, { userId: user.id, username: user.username });

    res.json({
      success: true,
      message: "Berhasil masuk!",
      token,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName || "",
        email: user.email || "",
        bio: user.bio || "",
        avatar: user.avatar || "avatar-1",
        joinDate: user.joinDate || new Date().toISOString(),
        theme: user.theme || "dark",
        language: user.language || "id",
        focusTarget: user.focusTarget || 4,
      },
    });
  });

  // Auth: Logout
  app.post("/api/auth/logout", (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      activeSessions.delete(token);
    }
    res.json({ success: true, message: "Berhasil keluar sesi." });
  });

  // Auth: Check Session
  app.get("/api/auth/session", (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ success: false });
    }
    const token = authHeader.split(" ")[1];
    const session = activeSessions.get(token);
    if (!session) {
      return res.status(401).json({ success: false });
    }
    
    const db = readDatabase();
    const user = db.users.find(u => u.id === session.userId);
    if (!user) {
      return res.status(401).json({ success: false });
    }
    
    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName || "",
        email: user.email || "",
        bio: user.bio || "",
        avatar: user.avatar || "avatar-1",
        joinDate: user.joinDate || new Date().toISOString(),
        theme: user.theme || "dark",
        language: user.language || "id",
        focusTarget: user.focusTarget || 4,
      },
    });
  });

  // Auth: Update Profile & Settings
  app.put("/api/auth/profile", authMiddleware, (req: any, res) => {
    const userId = req.user.userId;
    const { fullName, email, bio, avatar, theme, language, focusTarget } = req.body;

    const db = readDatabase();
    const index = db.users.findIndex(u => u.id === userId);

    if (index === -1) {
      return res.status(404).json({ success: false, message: "User tidak ditemukan." });
    }

    const currentUser = db.users[index];
    const updatedUser: UserRecord = {
      ...currentUser,
      fullName: fullName !== undefined ? fullName : currentUser.fullName,
      email: email !== undefined ? email : currentUser.email,
      bio: bio !== undefined ? bio : currentUser.bio,
      avatar: avatar !== undefined ? avatar : currentUser.avatar,
      theme: theme !== undefined ? theme : currentUser.theme,
      language: language !== undefined ? language : currentUser.language,
      focusTarget: focusTarget !== undefined ? Number(focusTarget) : currentUser.focusTarget,
    };

    db.users[index] = updatedUser;
    writeDatabase(db);

    res.json({
      success: true,
      message: "Profil berhasil diperbarui.",
      user: {
        id: updatedUser.id,
        username: updatedUser.username,
        fullName: updatedUser.fullName || "",
        email: updatedUser.email || "",
        bio: updatedUser.bio || "",
        avatar: updatedUser.avatar || "avatar-1",
        joinDate: updatedUser.joinDate || new Date().toISOString(),
        theme: updatedUser.theme || "dark",
        language: updatedUser.language || "id",
        focusTarget: updatedUser.focusTarget || 4,
      },
    });
  });

  // CRUD: Get Activities
  app.get("/api/activities", authMiddleware, (req: any, res) => {
    const userId = req.user.userId;
    const db = readDatabase();
    const userActivities = db.activities
      .filter(act => act.userId === userId)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    res.json({ success: true, data: userActivities });
  });

  // CRUD: Create Activity
  app.post("/api/activities", authMiddleware, (req: any, res) => {
    const userId = req.user.userId;
    const { title, description, category, priority, startTime, endTime } = req.body;

    if (!title || !category || !priority) {
      return res.status(400).json({ success: false, message: "Judul, kategori, dan prioritas wajib diisi." });
    }

    const db = readDatabase();
    const newActivity: ActivityRecord = {
      id: "act-" + Math.random().toString(36).substr(2, 9),
      userId,
      title,
      description: description || "",
      category,
      priority,
      startTime: startTime || "",
      endTime: endTime || "",
      isCompleted: false,
      createdAt: new Date().toISOString(),
    };

    db.activities.push(newActivity);
    writeDatabase(db);

    res.status(201).json({ success: true, data: newActivity });
  });

  // CRUD: Update Activity
  app.put("/api/activities/:id", authMiddleware, (req: any, res) => {
    const userId = req.user.userId;
    const activityId = req.params.id;
    const { title, description, category, priority, startTime, endTime, isCompleted } = req.body;

    const db = readDatabase();
    const index = db.activities.findIndex(act => act.id === activityId && act.userId === userId);

    if (index === -1) {
      return res.status(404).json({ success: false, message: "Aktivitas tidak ditemukan." });
    }

    const currentAct = db.activities[index];
    const updatedActivity: ActivityRecord = {
      ...currentAct,
      title: title !== undefined ? title : currentAct.title,
      description: description !== undefined ? description : currentAct.description,
      category: category !== undefined ? category : currentAct.category,
      priority: priority !== undefined ? priority : currentAct.priority,
      startTime: startTime !== undefined ? startTime : currentAct.startTime,
      endTime: endTime !== undefined ? endTime : currentAct.endTime,
      isCompleted: isCompleted !== undefined ? isCompleted : currentAct.isCompleted,
    };

    db.activities[index] = updatedActivity;
    writeDatabase(db);

    res.json({ success: true, data: updatedActivity });
  });

  // CRUD: Delete Activity
  app.delete("/api/activities/:id", authMiddleware, (req: any, res) => {
    const userId = req.user.userId;
    const activityId = req.params.id;

    const db = readDatabase();
    const filteredActivities = db.activities.filter(act => !(act.id === activityId && act.userId === userId));

    if (filteredActivities.length === db.activities.length) {
      return res.status(404).json({ success: false, message: "Aktivitas tidak ditemukan." });
    }

    db.activities = filteredActivities;
    writeDatabase(db);

    res.json({ success: true, message: "Aktivitas berhasil dihapus." });
  });

  // AI Recommendation Engine using Gemini
  app.post("/api/ai/recommend", authMiddleware, async (req: any, res) => {
    const userId = req.user.userId;
    const db = readDatabase();
    const userActivities = db.activities.filter(act => act.userId === userId);

    try {
      const client = getAIClient();
      if (!client) {
        return res.status(200).json({
          success: false,
          message: "Gemini API belum dikonfigurasi. Silakan tambahkan GEMINI_API_KEY di pengaturan rahasia Anda.",
          advice: "Saran Sederhana: Cobalah selesaikan aktivitas prioritas 'Tinggi' Anda terlebih dahulu di pagi hari ketika fokus Anda masih prima. Berikan jeda istirahat 5-10 menit di antara aktivitas menggunakan metode Pomodoro.",
        });
      }

      // Prepare context for Gemini model in Indonesian
      const activitiesContext = userActivities.map((act, index) => {
        return `${index + 1}. [${act.category}] ${act.title} - Prioritas: ${act.priority}, Waktu: ${act.startTime || "Fleksibel"} - ${act.endTime || "Fleksibel"}, Status: ${act.isCompleted ? "Selesai" : "Belum Selesai"}. Deskripsi: ${act.description}`;
      }).join("\n");

      const prompt = `Anda adalah seorang asisten pengelola waktu dan produktivitas pribadi yang sangat ramah, santun, dan berpengalaman.
Analisis daftar aktivitas pengguna berikut untuk hari ini:

Daftar Aktivitas Pengguna:
${activitiesContext || "(Tidak ada aktivitas terdaftar saat ini)"}

Tugas Anda adalah:
1. Berikan evaluasi singkat mengenai tingkat beban kerja pengguna hari ini (apakah realistis, terlalu padat, atau terlalu santai).
2. Tuliskan 3 tips taktis atau saran manajemen waktu yang dipersonalisasi berdasarkan kategori dan prioritas aktivitas mereka.
3. Rekomendasikan 1 aktivitas produktif atau kesehatan baru yang dapat meningkatkan rutinitas mereka saat ini.
4. Jawab dalam format bahasa Indonesia yang memotivasi, ramah, profesional, dan menggunakan penulisan Markdown terstruktur yang rapi. Jangan terlalu panjang, berikan ringkasan yang nyaman dibaca sekilas.`;

      const response = await client.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
      });

      const adviceText = response.text || "Tidak dapat menghasilkan saran saat ini.";

      res.json({
        success: true,
        advice: adviceText,
      });
    } catch (error: any) {
      console.error("Gemini AI API Error:", error);
      res.status(500).json({
        success: false,
        message: "Terjadi kesalahan internal saat memanggil asisten AI.",
        advice: "Saran Darurat: Tetap fokus pada tugas prioritas Tinggi Anda. Gunakan teknik time-boxing untuk membatasi durasi pengerjaan aktivitas agar tidak mengalami kelelahan.",
      });
    }
  });

  // AI Chat Assistant
  app.post("/api/ai/chat", authMiddleware, async (req: any, res) => {
    const userId = req.user.userId;
    const { messages } = req.body;
    
    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ success: false, message: "Pesan wajib berupa array." });
    }

    const db = readDatabase();
    const userActivities = db.activities.filter(act => act.userId === userId);
    const user = db.users.find(u => u.id === userId);

    try {
      const client = getAIClient();
      if (!client) {
        return res.json({
          success: true,
          reply: "Halo! Saya adalah asisten AI pribadi Anda. Saat ini GEMINI_API_KEY belum dikonfigurasi, jadi saya berjalan dalam mode asisten offline lokal.\n\nSaran singkat untuk hari Anda:\n- Selesaikan tugas berkategori **Kesehatan** atau **Pekerjaan** prioritas Tinggi Anda terlebih dahulu di pagi hari!\n- Jangan lupa beristirahat sejenak di antara sela-sela aktivitas harian Anda.\n\nBagaimana saya bisa membantu Anda mengatur rencana aktivitas hari ini?",
        });
      }

      // Prepare context of current activities
      const activitiesContext = userActivities.map((act, index) => {
        return `${index + 1}. [${act.category}] ${act.title} - Prioritas: ${act.priority}, Waktu: ${act.startTime || "Fleksibel"} - ${act.endTime || "Fleksibel"}, Status: ${act.isCompleted ? "Selesai" : "Belum Selesai"}. Deskripsi: ${act.description}`;
      }).join("\n");

      const systemInstruction = `Anda adalah seorang asisten AI pribadi yang sangat ramah, santun, suportif, dan cerdas untuk Dayly - aplikasi manajemen waktu dan aktivitas produktif.
Nama pengguna yang sedang Anda ajak bicara adalah: ${user?.fullName || user?.username || "Pengguna"}.
Bio pengguna saat ini: ${user?.bio || "(Belum diisi)"}.

Berikut adalah daftar aktivitas harian terkini pengguna di database:
${activitiesContext || "(Tidak ada aktivitas terdaftar saat ini)"}

Tugas Anda:
1. Jawab pertanyaan pengguna mengenai cara mengelola aktivitas harian, tips kebugaran, cara memprioritaskan pekerjaan, atau cara menyelesaikan tugas mereka hari ini.
2. Bantu pengguna merencanakan hari mereka secara terstruktur dan berikan motivasi positif.
3. Jawab dalam format bahasa Indonesia yang memotivasi, hangat, ramah, dan profesional.
4. Gunakan tulisan Markdown yang rapi (bold, bullet points) dan pastikan responnya ringkas serta mudah dibaca sekilas dalam panel widget chat yang relatif kecil.`;

      // Transform messages into contents array for generateContent
      const contents = messages.map((m: any) => {
        return {
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.text }],
        };
      });

      const response = await client.models.generateContent({
        model: "gemini-3.5-flash",
        contents: contents,
        config: {
          systemInstruction: systemInstruction,
        },
      });

      const replyText = response.text || "Maaf, asisten AI sedang beristirahat sejenak. Silakan kirim pesan kembali.";

      res.json({
        success: true,
        reply: replyText,
      });
    } catch (error: any) {
      console.error("Gemini Chat API Error:", error);
      res.status(500).json({
        success: false,
        message: "Terjadi kesalahan internal saat menghubungi asisten AI.",
        reply: "Maaf, terjadi kendala teknis saat memproses pesan Anda. Silakan coba kembali sesaat lagi.",
      });
    }
  });

  // Serve static assets with Vite middleware in development or static folder in production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is booted and running on http://localhost:${PORT}`);
  });
}

startServer();
