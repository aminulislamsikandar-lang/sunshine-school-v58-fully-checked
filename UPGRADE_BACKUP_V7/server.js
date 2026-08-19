import "dotenv/config";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import initSqlJs from "sql.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const PORT = Number(process.env.PORT || 5000);
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const JWT_SECRET = process.env.JWT_SECRET || "development-only-secret";
const TRUSTED_ORIGINS = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean);

const databasePath = process.env.DATABASE_PATH || "./school.db";
const resolvedDatabasePath = path.resolve(databasePath);

app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(cors({
  origin(origin, callback) {
    if (!origin || TRUSTED_ORIGINS.includes(origin)) return callback(null, true);
    return callback(new Error("CORS origin is not allowed."));
  },
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

const requestLog = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 120;

function apiRateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip || "unknown";
  const current = requestLog.get(key);

  if (!current || now - current.startedAt > RATE_WINDOW_MS) {
    requestLog.set(key, { startedAt: now, count: 1 });
    return next();
  }

  current.count += 1;
  if (current.count > RATE_LIMIT) {
    return res.status(429).json({
      success: false,
      message: "Too many requests. Please try again later."
    });
  }

  next();
}

app.use("/api", apiRateLimit);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SQL = await initSqlJs({
  locateFile: (file) =>
    path.join(__dirname, "..", "node_modules", "sql.js", "dist", file)
});

let db;
if (fs.existsSync(resolvedDatabasePath)) {
  db = new SQL.Database(fs.readFileSync(resolvedDatabasePath));
} else {
  db = new SQL.Database();
}

function persistDatabase() {
  const binary = db.export();
  fs.mkdirSync(path.dirname(resolvedDatabasePath), { recursive: true });
  fs.writeFileSync(resolvedDatabasePath, Buffer.from(binary));
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function queryOne(sql, params = []) {
  return queryAll(sql, params)[0] || null;
}

function run(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.run(params);
  const changes = db.getRowsModified();
  stmt.free();
  persistDatabase();
  return { changes };
}

function insert(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.run(params);
  stmt.free();
  const row = queryOne("SELECT last_insert_rowid() AS id");
  persistDatabase();
  return { lastInsertRowid: row?.id ?? null };
}

function count(table, where = "") {
  const row = queryOne(
    `SELECT COUNT(*) AS count FROM ${table}${where ? ` WHERE ${where}` : ""}`
  );
  return Number(row?.count || 0);
}

db.run("PRAGMA foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS school_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  school_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS leaders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  name TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS programmes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS achievers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  institution TEXT NOT NULL,
  achievement TEXT NOT NULL DEFAULT 'NEET Qualified',
  photo_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS news_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  event_date TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS gallery (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  image_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS enquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS site_content (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  hero_kicker TEXT NOT NULL DEFAULT 'WELCOME TO ADARSHA SENIOR SECONDARY SCHOOL',
  hero_title TEXT NOT NULL DEFAULT 'Where Curiosity Meets',
  hero_emphasis TEXT NOT NULL DEFAULT 'Excellence',
  hero_description TEXT NOT NULL DEFAULT 'A nurturing environment that inspires young minds to learn, grow and lead with confidence.',
  hero_image_url TEXT NOT NULL DEFAULT '',
  announcement_text TEXT NOT NULL DEFAULT 'Admissions Open for 2025–26 • New academic session begins soon',
  admissions_title TEXT NOT NULL DEFAULT 'Admissions Open 2025–26',
  admissions_description TEXT NOT NULL DEFAULT 'Give your child a joyful, safe and inspiring place to learn and grow.',
  years_excellence TEXT NOT NULL DEFAULT '22+',
  students_count TEXT NOT NULL DEFAULT '4500+',
  faculty_count TEXT NOT NULL DEFAULT '150+',
  pass_percentage TEXT NOT NULL DEFAULT '98%'
);

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admission_no TEXT NOT NULL UNIQUE,
  roll_no TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  guardian_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT '',
  date_of_birth TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS faculty (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  designation TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER,
  action TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  entity_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teacher_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  employee_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teacher_classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL,
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  UNIQUE(teacher_id,class_name,section,subject),
  FOREIGN KEY(teacher_id) REFERENCES teacher_accounts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  teacher_id INTEGER NOT NULL,
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  attendance_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('present','absent','late','leave')),
  remarks TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(student_id,attendance_date,subject),
  FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY(teacher_id) REFERENCES teacher_accounts(id) ON DELETE CASCADE
);
`);

// Safe migrations for databases created by earlier upgrades.
try {
  const cols = queryAll("PRAGMA table_info(students)").map((c) => c.name);
  const migrations = [
    ["roll_no", "TEXT NOT NULL DEFAULT ''"],
    ["gender", "TEXT NOT NULL DEFAULT ''"],
    ["date_of_birth", "TEXT NOT NULL DEFAULT ''"],
    ["address", "TEXT NOT NULL DEFAULT ''"],
    ["photo_url", "TEXT NOT NULL DEFAULT ''"]
  ];
  for (const [name, definition] of migrations) {
    if (!cols.includes(name)) db.run(`ALTER TABLE students ADD COLUMN ${name} ${definition}`);
  }
  persistDatabase();
} catch (error) {
  console.error("Student schema migration failed:", error);
}

function seed() {
  if (!count("teacher_accounts")) {
    insert("INSERT INTO teacher_accounts (full_name,employee_id,email,password_hash,subject,status) VALUES (?,?,?,?,?,?)", [
      "Demo Class Teacher",
      "T-001",
      "teacher@adarsha.edu.in",
      bcrypt.hashSync("Teacher@12345", 12),
      "All Subjects",
      "active"
    ]);
  }
  const demoTeacher = queryOne("SELECT id FROM teacher_accounts WHERE employee_id=?", ["T-001"]);
  if (demoTeacher && !count("teacher_classes", "teacher_id=" + Number(demoTeacher.id))) {
    insert("INSERT OR IGNORE INTO teacher_classes (teacher_id,class_name,section,subject) VALUES (?,?,?,?)", [demoTeacher.id,"VI","A","All Subjects"]);
  }

  if (!count("admins")) {
    insert(
      `INSERT INTO admins (name,email,password_hash,role) VALUES (?,?,?,?)`,
      [
        "School Administrator",
        "admin@sunshinepublic.edu.in",
        bcrypt.hashSync("Admin@12345", 12),
        "admin"
      ]
    );
  }

  if (!count("school_settings")) {
    insert(
      `INSERT INTO school_settings (id,school_name,email,phone,address) VALUES (1,?,?,?,?)`,
      [
        "Adarsha Senior Secondary School",
        "info@sunshinepublic.edu.in",
        "+91 98765 43210",
        "Tupamari, Kamrup, Assam, 781127"
      ]
    );
  } else {
    run(`UPDATE school_settings SET school_name=? WHERE id=1 AND school_name='Sunshine Public School'`, ["Adarsha Senior Secondary School"]);
  }

  if (!count("site_content")) {
    insert(`INSERT INTO site_content (id,hero_kicker,hero_title,hero_emphasis,hero_description,hero_image_url,announcement_text,admissions_title,admissions_description,years_excellence,students_count,faculty_count,pass_percentage) VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      "WELCOME TO ADARSHA SENIOR SECONDARY SCHOOL",
      "Where Curiosity Meets",
      "Excellence",
      "A nurturing environment that inspires young minds to learn, grow and lead with confidence.",
      "/images/hero.png",
      "Admissions Open for 2025–26 • New academic session begins soon",
      "Admissions Open 2025–26",
      "Give your child a joyful, safe and inspiring place to learn and grow.",
      "22+", "4500+", "150+", "98%"
    ]);
  }

  if (!count("leaders")) {
    const rows = [
      ["PRINCIPAL","Dr. Rakesh Sharma","We believe every child can learn, grow and lead.","https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=500&q=90",1],
      ["CHAIRMAN","Mr. Arun Mehta","Education builds the foundation of a responsible society.","https://images.unsplash.com/photo-1551836022-d5d88e9218df?auto=format&fit=crop&w=500&q=90",2],
      ["EXECUTIVE CHAIRMAN","Mr. Rajiv Sharma","Our mission is to combine knowledge, values and confidence.","https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=500&q=90",3]
    ];
    for (const row of rows) {
      insert(`INSERT INTO leaders (role,name,message,photo_url,sort_order) VALUES (?,?,?,?,?)`, row);
    }
  }

  if (!count("programmes")) {
    const rows = [
      ["Adarsha Super Special Group","Classes VI to XII","Focused academic groups with mentoring and continuous assessment.","📚",1],
      ["Digital Laboratory & Classroom","Smart Learning","Technology-enabled classrooms for interactive learning.","💻",2],
      ["Computer Education","Digital Skills","Practical computer education for a technology-driven future.","🖥️",3],
      ["Art Education","Creative Development","Creative activities that encourage imagination and expression.","🎨",4],
      ["Morning Assembly & NCC","Discipline & Leadership","Activities that develop discipline, teamwork and leadership.","🏅",5],
      ["Science & Practical Learning","Hands-on Education","Experiments and projects that connect classroom concepts with real life.","🔬",6]
    ];
    for (const row of rows) {
      insert(`INSERT INTO programmes (title,subtitle,description,icon,sort_order) VALUES (?,?,?,?,?)`, row);
    }
  }

  if (!count("achievers")) {
    const rows = [
      ["Imran Hussain","F.A.A Medical College","NEET Qualified","https://images.unsplash.com/photo-1531123897727-8f129e1688ce?auto=format&fit=crop&w=400&q=90"],
      ["Abdus Samim Mondal","Jorhat Medical College","NEET Qualified","https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&q=90"],
      ["Ramjan Ali","GM College, Sri Nagar","NEET Qualified","https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=400&q=90"]
    ];
    for (const row of rows) {
      insert(`INSERT INTO achievers (name,institution,achievement,photo_url) VALUES (?,?,?,?)`, row);
    }
  }

  if (!count("news_events")) {
    const rows = [
      ["CAMPUS EVENT","Annual Function & Cultural Celebration","A memorable evening of music, dance, drama and student performances.","https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=900&q=90","2025-02-18"],
      ["SPECIAL GUEST","Zubeen Garg Visits Sunshine Public School","An inspiring campus moment with music, interaction and encouragement.","https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=900&q=90","2025-02-02"],
      ["ACHIEVEMENT","Award Winning Ceremony","Celebrating academic excellence, leadership and contribution.","https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=900&q=90","2025-01-20"],
      ["SPORTS","Annual Sports Day","Teamwork, healthy competition and unforgettable sporting moments.","https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=900&q=90","2025-01-12"]
    ];
    for (const row of rows) {
      insert(`INSERT INTO news_events (category,title,description,image_url,event_date) VALUES (?,?,?,?,?)`, row);
    }
  }

  if (!count("gallery")) {
    const rows = [
      ["Annual Function","https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=800&q=90"],
      ["Sports Day","https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=800&q=90"],
      ["Science Exhibition","https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=800&q=90"],
      ["School Campus","https://images.unsplash.com/photo-1580582932707-520aed937b7b?auto=format&fit=crop&w=800&q=90"]
    ];
    for (const row of rows) {
      insert(`INSERT INTO gallery (title,image_url) VALUES (?,?)`, row);
    }
  }
}

seed();
persistDatabase();

function requireAdmin(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";

  if (!token) {
    return res.status(401).json({ success:false, message:"Authentication required." });
  }

  try {
    req.admin = jwt.verify(token, JWT_SECRET, {
      issuer: "sunshine-school",
      audience: "sunshine-school-admin"
    });
    next();
  } catch {
    return res.status(401).json({ success:false, message:"Invalid or expired token." });
  }
}

function requireFields(body, fields) {
  return fields.every((field) => String(body?.[field] ?? "").trim());
}

function logActivity(adminId, action, entity = "", entityId = null) {
  try {
    insert("INSERT INTO activity_log (admin_id,action,entity,entity_id) VALUES (?,?,?,?)", [adminId, action, entity, entityId]);
  } catch {}
}

app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    service: "sunshine-school-api",
    status: "healthy",
    database: "connected",
    part: 5
  });
});

app.get("/api", (_req, res) => {
  res.json({
    name: "Sunshine Public School API",
    version: "1.0.2",
    status: "online"
  });
});

app.post("/api/auth/login", (req, res) => {
  const { email = "", password = "" } = req.body ?? {};
  const admin = queryOne("SELECT * FROM admins WHERE email = ?", [email.trim().toLowerCase()]);

  if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
    return res.status(401).json({ success:false, message:"Invalid email or password." });
  }

  const token = jwt.sign(
    { id: admin.id, email: admin.email, role: admin.role, name: admin.name },
    JWT_SECRET,
    { expiresIn:"8h", issuer:"sunshine-school", audience:"sunshine-school-admin" }
  );

  res.json({
    success:true,
    data:{
      token,
      admin:{ id:admin.id, name:admin.name, email:admin.email, role:admin.role }
    }
  });
});

app.get("/api/auth/me", requireAdmin, (req, res) => {
  const admin = queryOne(
    "SELECT id,name,email,role,created_at FROM admins WHERE id = ?",
    [req.admin.id]
  );
  if (!admin) return res.status(401).json({success:false,message:"Admin account not found."});
  res.json({success:true,data:admin});
});

app.get("/api/school", (_req,res) =>
  res.json({success:true,data:queryOne("SELECT * FROM school_settings WHERE id=1")})
);

app.get("/api/site-content", (_req,res) =>
  res.json({success:true,data:queryOne("SELECT * FROM site_content WHERE id=1")})
);

app.get("/api/leaders", (_req,res) =>
  res.json({success:true,data:queryAll("SELECT * FROM leaders ORDER BY sort_order,id")})
);

app.get("/api/programmes", (_req,res) =>
  res.json({success:true,data:queryAll("SELECT * FROM programmes ORDER BY sort_order,id")})
);

app.get("/api/achievers", (_req,res) =>
  res.json({success:true,data:queryAll("SELECT * FROM achievers ORDER BY id")})
);

app.get("/api/news-events", (_req,res) =>
  res.json({success:true,data:queryAll("SELECT * FROM news_events ORDER BY COALESCE(event_date,created_at) DESC,id DESC")})
);

app.get("/api/gallery", (_req,res) =>
  res.json({success:true,data:queryAll("SELECT * FROM gallery ORDER BY id DESC")})
);

app.post("/api/enquiries", (req,res) => {
  const {full_name,phone,email,class_name="",message=""} = req.body ?? {};

  if (!requireFields(req.body, ["full_name","phone","email"])) {
    return res.status(400).json({
      success:false,
      message:"Full name, phone and email are required."
    });
  }

  const result = insert(
    `INSERT INTO enquiries (full_name,phone,email,class_name,message) VALUES (?,?,?,?,?)`,
    [
      full_name.trim(),
      phone.trim(),
      email.trim().toLowerCase(),
      String(class_name).trim(),
      String(message).trim()
    ]
  );

  res.status(201).json({
    success:true,
    message:"Enquiry submitted successfully.",
    id:result.lastInsertRowid
  });
});

app.get("/api/enquiries", requireAdmin, (_req,res) =>
  res.json({
    success:true,
    data:queryAll("SELECT * FROM enquiries ORDER BY created_at DESC,id DESC")
  })
);

app.get("/api/admin/stats", requireAdmin, (_req,res) => {
  res.json({
    success:true,
    data:{
      leaders:count("leaders"),
      programmes:count("programmes"),
      achievers:count("achievers"),
      news:count("news_events"),
      gallery:count("gallery"),
      students:count("students"),
      faculty:count("faculty","status='active'"),
      enquiries:count("enquiries"),
      new_enquiries:count("enquiries","status='new'")
    }
  });
});

app.get("/api/admin/enquiries", requireAdmin, (_req,res) =>
  res.json({
    success:true,
    data:queryAll("SELECT * FROM enquiries ORDER BY created_at DESC,id DESC")
  })
);

app.patch("/api/admin/enquiries/:id", requireAdmin, (req,res) => {
  const {status} = req.body ?? {};
  if (!["new","contacted","resolved"].includes(status)) {
    return res.status(400).json({success:false,message:"Invalid enquiry status."});
  }

  const result = run(
    "UPDATE enquiries SET status=? WHERE id=?",
    [status, req.params.id]
  );

  if (!result.changes) {
    return res.status(404).json({success:false,message:"Enquiry not found."});
  }

  res.json({success:true});
});

app.patch("/api/admin/school", requireAdmin, (req,res) => {
  const {school_name,email,phone,address} = req.body ?? {};
  if (!requireFields(req.body,["school_name","email","phone","address"])) {
    return res.status(400).json({success:false,message:"School name, email, phone and address are required."});
  }
  run("UPDATE school_settings SET school_name=?,email=?,phone=?,address=?,updated_at=CURRENT_TIMESTAMP WHERE id=1", [school_name.trim(),email.trim().toLowerCase(),phone.trim(),address.trim()]);
  logActivity(req.admin.id,"updated","school_settings",1);
  res.json({success:true,data:queryOne("SELECT * FROM school_settings WHERE id=1")});
});

app.patch("/api/admin/site-content", requireAdmin, (req,res) => {
  const allowed = ["hero_kicker","hero_title","hero_emphasis","hero_description","hero_image_url","announcement_text","admissions_title","admissions_description","years_excellence","students_count","faculty_count","pass_percentage"];
  const current = queryOne("SELECT * FROM site_content WHERE id=1");
  const values = allowed.map(k => req.body?.[k] !== undefined ? String(req.body[k]) : current[k]);
  run(`UPDATE site_content SET ${allowed.map(k=>`${k}=?`).join(",")} WHERE id=1`, values);
  logActivity(req.admin.id,"updated","site_content",1);
  res.json({success:true,data:queryOne("SELECT * FROM site_content WHERE id=1")});
});

app.patch("/api/admin/auth/password", requireAdmin, (req,res) => {
  const {current_password,new_password} = req.body ?? {};
  if (!current_password || !new_password || String(new_password).length < 8) {
    return res.status(400).json({success:false,message:"Current password and a new password of at least 8 characters are required."});
  }
  const admin = queryOne("SELECT * FROM admins WHERE id=?", [req.admin.id]);
  if (!admin || !bcrypt.compareSync(current_password, admin.password_hash)) {
    return res.status(401).json({success:false,message:"Current password is incorrect."});
  }
  run("UPDATE admins SET password_hash=? WHERE id=?", [bcrypt.hashSync(String(new_password),12), req.admin.id]);
  logActivity(req.admin.id,"changed_password","admins",req.admin.id);
  res.json({success:true,message:"Password changed successfully. Please sign in again."});
});

app.get("/api/admin/activity", requireAdmin, (_req,res) =>
  res.json({success:true,data:queryAll(`SELECT a.*, COALESCE(ad.name,'Administrator') AS admin_name FROM activity_log a LEFT JOIN admins ad ON ad.id=a.admin_id ORDER BY a.created_at DESC,a.id DESC LIMIT 30`)})
);

app.post("/api/admin/leaders", requireAdmin, (req,res) => {
  const {role,name,message="",photo_url="",sort_order=0} = req.body ?? {};
  if (!requireFields(req.body,["role","name"])) {
    return res.status(400).json({success:false,message:"Role and name are required."});
  }

  const result = insert(
    "INSERT INTO leaders (role,name,message,photo_url,sort_order) VALUES (?,?,?,?,?)",
    [role.trim(),name.trim(),message.trim(),photo_url.trim(),Number(sort_order)||0]
  );
  res.status(201).json({success:true,id:result.lastInsertRowid});
});

app.delete("/api/admin/leaders/:id", requireAdmin, (req,res) => {
  const result = run("DELETE FROM leaders WHERE id=?", [req.params.id]);
  if (!result.changes) return res.status(404).json({success:false,message:"Leader not found."});
  res.json({success:true});
});

app.post("/api/admin/programmes", requireAdmin, (req,res) => {
  const {title,subtitle="",description="",icon="",sort_order=0} = req.body ?? {};
  if (!requireFields(req.body,["title"])) {
    return res.status(400).json({success:false,message:"Title is required."});
  }

  const result = insert(
    "INSERT INTO programmes (title,subtitle,description,icon,sort_order) VALUES (?,?,?,?,?)",
    [title.trim(),subtitle.trim(),description.trim(),icon.trim(),Number(sort_order)||0]
  );
  res.status(201).json({success:true,id:result.lastInsertRowid});
});

app.delete("/api/admin/programmes/:id", requireAdmin, (req,res) => {
  const result = run("DELETE FROM programmes WHERE id=?", [req.params.id]);
  if (!result.changes) return res.status(404).json({success:false,message:"Programme not found."});
  res.json({success:true});
});

app.post("/api/admin/achievers", requireAdmin, (req,res) => {
  const {name,institution,achievement="NEET Qualified",photo_url=""} = req.body ?? {};
  if (!requireFields(req.body,["name","institution"])) {
    return res.status(400).json({success:false,message:"Name and institution are required."});
  }

  const result = insert(
    "INSERT INTO achievers (name,institution,achievement,photo_url) VALUES (?,?,?,?)",
    [name.trim(),institution.trim(),achievement.trim(),photo_url.trim()]
  );
  res.status(201).json({success:true,id:result.lastInsertRowid});
});

app.delete("/api/admin/achievers/:id", requireAdmin, (req,res) => {
  const result = run("DELETE FROM achievers WHERE id=?", [req.params.id]);
  if (!result.changes) return res.status(404).json({success:false,message:"Achiever not found."});
  res.json({success:true});
});

app.post("/api/admin/news-events", requireAdmin, (req,res) => {
  const {category,title,description="",image_url="",event_date=null} = req.body ?? {};
  if (!requireFields(req.body,["category","title"])) {
    return res.status(400).json({success:false,message:"Category and title are required."});
  }

  const result = insert(
    "INSERT INTO news_events (category,title,description,image_url,event_date) VALUES (?,?,?,?,?)",
    [category.trim(),title.trim(),description.trim(),image_url.trim(),event_date || null]
  );
  res.status(201).json({success:true,id:result.lastInsertRowid});
});

app.delete("/api/admin/news-events/:id", requireAdmin, (req,res) => {
  const result = run("DELETE FROM news_events WHERE id=?", [req.params.id]);
  if (!result.changes) return res.status(404).json({success:false,message:"News item not found."});
  res.json({success:true});
});

app.post("/api/admin/gallery", requireAdmin, (req,res) => {
  const {title,image_url} = req.body ?? {};
  if (!requireFields(req.body,["title","image_url"])) {
    return res.status(400).json({success:false,message:"Title and image URL are required."});
  }

  const result = insert(
    "INSERT INTO gallery (title,image_url) VALUES (?,?)",
    [title.trim(),image_url.trim()]
  );
  res.status(201).json({success:true,id:result.lastInsertRowid});
});

app.delete("/api/admin/gallery/:id", requireAdmin, (req,res) => {
  const result = run("DELETE FROM gallery WHERE id=?", [req.params.id]);
  if (!result.changes) return res.status(404).json({success:false,message:"Gallery item not found."});
  res.json({success:true});
});



app.patch("/api/admin/leaders/:id", requireAdmin, (req,res) => { const {role,name,message="",photo_url="",sort_order=0}=req.body??{}; if(!requireFields(req.body,["role","name"])) return res.status(400).json({success:false,message:"Role and name are required."}); const result=run("UPDATE leaders SET role=?,name=?,message=?,photo_url=?,sort_order=? WHERE id=?",[role.trim(),name.trim(),message.trim(),photo_url.trim(),Number(sort_order)||0,req.params.id]); if(!result.changes)return res.status(404).json({success:false,message:"Leader not found."}); logActivity(req.admin.id,"updated","leader",req.params.id); res.json({success:true}); });
app.patch("/api/admin/programmes/:id", requireAdmin, (req,res) => { const {title,subtitle="",description="",icon="",sort_order=0}=req.body??{}; if(!requireFields(req.body,["title"])) return res.status(400).json({success:false,message:"Title is required."}); const result=run("UPDATE programmes SET title=?,subtitle=?,description=?,icon=?,sort_order=? WHERE id=?",[title.trim(),subtitle.trim(),description.trim(),icon.trim(),Number(sort_order)||0,req.params.id]); if(!result.changes)return res.status(404).json({success:false,message:"Programme not found."}); logActivity(req.admin.id,"updated","programme",req.params.id); res.json({success:true}); });
app.patch("/api/admin/achievers/:id", requireAdmin, (req,res) => { const {name,institution,achievement="NEET Qualified",photo_url=""}=req.body??{}; if(!requireFields(req.body,["name","institution"])) return res.status(400).json({success:false,message:"Name and institution are required."}); const result=run("UPDATE achievers SET name=?,institution=?,achievement=?,photo_url=? WHERE id=?",[name.trim(),institution.trim(),achievement.trim(),photo_url.trim(),req.params.id]); if(!result.changes)return res.status(404).json({success:false,message:"Achiever not found."}); logActivity(req.admin.id,"updated","achiever",req.params.id); res.json({success:true}); });
app.patch("/api/admin/news-events/:id", requireAdmin, (req,res) => { const {category,title,description="",image_url="",event_date=null}=req.body??{}; if(!requireFields(req.body,["category","title"])) return res.status(400).json({success:false,message:"Category and title are required."}); const result=run("UPDATE news_events SET category=?,title=?,description=?,image_url=?,event_date=? WHERE id=?",[category.trim(),title.trim(),description.trim(),image_url.trim(),event_date||null,req.params.id]); if(!result.changes)return res.status(404).json({success:false,message:"News item not found."}); logActivity(req.admin.id,"updated","news_event",req.params.id); res.json({success:true}); });
app.patch("/api/admin/gallery/:id", requireAdmin, (req,res) => { const {title,image_url}=req.body??{}; if(!requireFields(req.body,["title","image_url"])) return res.status(400).json({success:false,message:"Title and image URL are required."}); const result=run("UPDATE gallery SET title=?,image_url=? WHERE id=?",[title.trim(),image_url.trim(),req.params.id]); if(!result.changes)return res.status(404).json({success:false,message:"Gallery item not found."}); logActivity(req.admin.id,"updated","gallery",req.params.id); res.json({success:true}); });

app.get("/api/students", requireAdmin, (_req,res) => res.json({success:true,data:queryAll("SELECT * FROM students ORDER BY class_name, section, roll_no, full_name")}));
app.post("/api/admin/students", requireAdmin, (req,res) => {
  const {admission_no,roll_no="",full_name,class_name,section="",guardian_name="",phone="",gender="",date_of_birth="",address="",photo_url="",status="active"}=req.body ?? {};
  if (!requireFields(req.body,["admission_no","full_name","class_name"])) return res.status(400).json({success:false,message:"Admission number, name and class are required."});
  try {
    const result=insert("INSERT INTO students (admission_no,roll_no,full_name,class_name,section,guardian_name,phone,gender,date_of_birth,address,photo_url,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",[admission_no.trim(),roll_no.trim(),full_name.trim(),class_name.trim(),section.trim(),guardian_name.trim(),phone.trim(),gender.trim(),date_of_birth.trim(),address.trim(),photo_url.trim(),status]);
    logActivity(req.admin.id,"created","student",result.lastInsertRowid);
    res.status(201).json({success:true,id:result.lastInsertRowid});
  } catch { res.status(409).json({success:false,message:"Admission number already exists."}); }
});
app.patch("/api/admin/students/:id", requireAdmin, (req,res) => {
  const {admission_no,roll_no="",full_name,class_name,section="",guardian_name="",phone="",gender="",date_of_birth="",address="",photo_url="",status="active"}=req.body ?? {};
  if (!requireFields(req.body,["admission_no","full_name","class_name"])) return res.status(400).json({success:false,message:"Admission number, name and class are required."});
  const result=run("UPDATE students SET admission_no=?,roll_no=?,full_name=?,class_name=?,section=?,guardian_name=?,phone=?,gender=?,date_of_birth=?,address=?,photo_url=?,status=? WHERE id=?",[admission_no.trim(),roll_no.trim(),full_name.trim(),class_name.trim(),section.trim(),guardian_name.trim(),phone.trim(),gender.trim(),date_of_birth.trim(),address.trim(),photo_url.trim(),status,req.params.id]);
  if (!result.changes) return res.status(404).json({success:false,message:"Student not found."});
  logActivity(req.admin.id,"updated","student",req.params.id); res.json({success:true});
});
app.delete("/api/admin/students/:id", requireAdmin, (req,res) => { const result=run("DELETE FROM students WHERE id=?",[req.params.id]); if(!result.changes)return res.status(404).json({success:false,message:"Student not found."}); logActivity(req.admin.id,"deleted","student",req.params.id); res.json({success:true}); });

app.get("/api/faculty", (_req,res) => res.json({success:true,data:queryAll("SELECT * FROM faculty WHERE status='active' ORDER BY id DESC")}));
app.get("/api/admin/faculty", requireAdmin, (_req,res) => res.json({success:true,data:queryAll("SELECT * FROM faculty ORDER BY id DESC")}));
app.post("/api/admin/faculty", requireAdmin, (req,res) => {
  const {full_name,designation,department="",email="",phone="",photo_url="",status="active"}=req.body ?? {};
  if (!requireFields(req.body,["full_name","designation"])) return res.status(400).json({success:false,message:"Name and designation are required."});
  const result=insert("INSERT INTO faculty (full_name,designation,department,email,phone,photo_url,status) VALUES (?,?,?,?,?,?,?)",[full_name.trim(),designation.trim(),department.trim(),email.trim().toLowerCase(),phone.trim(),photo_url.trim(),status]);
  logActivity(req.admin.id,"created","faculty",result.lastInsertRowid); res.status(201).json({success:true,id:result.lastInsertRowid});
});
app.patch("/api/admin/faculty/:id", requireAdmin, (req,res) => {
  const {full_name,designation,department="",email="",phone="",photo_url="",status="active"}=req.body ?? {};
  if (!requireFields(req.body,["full_name","designation"])) return res.status(400).json({success:false,message:"Name and designation are required."});
  const result=run("UPDATE faculty SET full_name=?,designation=?,department=?,email=?,phone=?,photo_url=?,status=? WHERE id=?",[full_name.trim(),designation.trim(),department.trim(),email.trim().toLowerCase(),phone.trim(),photo_url.trim(),status,req.params.id]);
  if(!result.changes)return res.status(404).json({success:false,message:"Faculty member not found."});
  logActivity(req.admin.id,"updated","faculty",req.params.id); res.json({success:true});
});
app.delete("/api/admin/faculty/:id", requireAdmin, (req,res) => { const result=run("DELETE FROM faculty WHERE id=?",[req.params.id]); if(!result.changes)return res.status(404).json({success:false,message:"Faculty member not found."}); logActivity(req.admin.id,"deleted","faculty",req.params.id); res.json({success:true}); });


// =========================================================
// TEACHER AUTHENTICATION, CLASS ASSIGNMENTS & ATTENDANCE
// =========================================================

function requireTeacher(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return res.status(401).json({success:false,message:"Teacher authentication required."});
  try {
    req.teacher = jwt.verify(token, JWT_SECRET, {issuer:"sunshine-school", audience:"sunshine-school-teacher"});
    next();
  } catch {
    return res.status(401).json({success:false,message:"Invalid or expired teacher token."});
  }
}

app.post("/api/auth/teacher-login", (req,res) => {
  const {email="",password=""}=req.body??{};
  const teacher=queryOne("SELECT * FROM teacher_accounts WHERE email=? AND status='active'",[email.trim().toLowerCase()]);
  if(!teacher || !bcrypt.compareSync(password,teacher.password_hash)) return res.status(401).json({success:false,message:"Invalid teacher email or password."});
  const token=jwt.sign({id:teacher.id,email:teacher.email,role:"teacher",name:teacher.full_name},JWT_SECRET,{expiresIn:"8h",issuer:"sunshine-school",audience:"sunshine-school-teacher"});
  res.json({success:true,data:{token,teacher:{id:teacher.id,name:teacher.full_name,email:teacher.email,employee_id:teacher.employee_id,subject:teacher.subject}}});
});

app.get("/api/teacher/me",requireTeacher,(req,res)=>{
  const teacher=queryOne("SELECT id,full_name,employee_id,email,subject,status,created_at FROM teacher_accounts WHERE id=?",[req.teacher.id]);
  if(!teacher || teacher.status!=="active") return res.status(401).json({success:false,message:"Teacher account is unavailable."});
  res.json({success:true,data:teacher});
});

app.get("/api/teacher/classes",requireTeacher,(req,res)=>{
  res.json({success:true,data:queryAll("SELECT id,class_name,section,subject FROM teacher_classes WHERE teacher_id=? ORDER BY class_name,section,subject",[req.teacher.id])});
});

app.get("/api/teacher/students",requireTeacher,(req,res)=>{
  const {class_name="",section=""}=req.query;
  if(!class_name) return res.status(400).json({success:false,message:"Class is required."});
  const assigned=queryOne("SELECT id FROM teacher_classes WHERE teacher_id=? AND class_name=? AND section=?",[req.teacher.id,String(class_name),String(section||"")]);
  if(!assigned) return res.status(403).json({success:false,message:"This class is not assigned to you."});
  res.json({success:true,data:queryAll("SELECT id,admission_no,roll_no,full_name,class_name,section,guardian_name,phone,gender,date_of_birth,address,photo_url,status FROM students WHERE class_name=? AND section=? AND status='active' ORDER BY CASE WHEN roll_no GLOB '[0-9]*' THEN CAST(roll_no AS INTEGER) ELSE 999999 END, full_name",[class_name,section||""])});
});

app.get("/api/teacher/attendance",requireTeacher,(req,res)=>{
  const {class_name="",section="",subject="",date=""}=req.query;
  if(!class_name || !date) return res.status(400).json({success:false,message:"Class and date are required."});
  const assigned=queryOne("SELECT id FROM teacher_classes WHERE teacher_id=? AND class_name=? AND section=? AND (subject=? OR subject='All Subjects')",[req.teacher.id,class_name,section||"",subject||""]);
  if(!assigned) return res.status(403).json({success:false,message:"This class/subject is not assigned to you."});
  const rows=queryAll(`SELECT s.id,s.admission_no,s.roll_no,s.full_name,s.class_name,s.section,COALESCE(a.status,'present') AS status,COALESCE(a.remarks,'') AS remarks\n    FROM students s LEFT JOIN attendance a ON a.student_id=s.id AND a.attendance_date=? AND a.subject=?\n    WHERE s.class_name=? AND s.section=? AND s.status='active'\n    ORDER BY CASE WHEN s.roll_no GLOB '[0-9]*' THEN CAST(s.roll_no AS INTEGER) ELSE 999999 END,s.full_name`,[date,subject||"All Subjects",class_name,section||""]);
  res.json({success:true,data:rows});
});

app.post("/api/teacher/attendance",requireTeacher,(req,res)=>{
  const {class_name="",section="",subject="All Subjects",date="",records=[]}=req.body??{};
  if(!class_name || !date || !Array.isArray(records) || !records.length) return res.status(400).json({success:false,message:"Class, date and attendance records are required."});
  const assigned=queryOne("SELECT id FROM teacher_classes WHERE teacher_id=? AND class_name=? AND section=? AND (subject=? OR subject='All Subjects')",[req.teacher.id,class_name,section||"",subject]);
  if(!assigned) return res.status(403).json({success:false,message:"This class/subject is not assigned to you."});
  const allowed=new Set(["present","absent","late","leave"]);
  let saved=0;
  for(const record of records){
    const studentId=Number(record.student_id); const status=String(record.status||"");
    if(!studentId || !allowed.has(status)) continue;
    const student=queryOne("SELECT id FROM students WHERE id=? AND class_name=? AND section=? AND status='active'",[studentId,class_name,section||""]);
    if(!student) continue;
    db.run(`INSERT INTO attendance (student_id,teacher_id,class_name,section,subject,attendance_date,status,remarks,updated_at) VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)\n      ON CONFLICT(student_id,attendance_date,subject) DO UPDATE SET teacher_id=excluded.teacher_id,class_name=excluded.class_name,section=excluded.section,status=excluded.status,remarks=excluded.remarks,updated_at=CURRENT_TIMESTAMP`,[studentId,req.teacher.id,class_name,section||"",subject,date,status,String(record.remarks||"")]);
    saved++;
  }
  persistDatabase();
  res.json({success:true,saved});
});

app.get("/api/teacher/attendance/history",requireTeacher,(req,res)=>{
  const {class_name="",section="",from="",to=""}=req.query;
  const clauses=["a.teacher_id=?"]; const params=[req.teacher.id];
  if(class_name){clauses.push("a.class_name=?");params.push(class_name)}
  if(section!==""){clauses.push("a.section=?");params.push(section)}
  if(from){clauses.push("a.attendance_date>=?");params.push(from)}
  if(to){clauses.push("a.attendance_date<=?");params.push(to)}
  const rows=queryAll(`SELECT a.attendance_date,a.class_name,a.section,a.subject,COUNT(*) AS total_students,SUM(CASE WHEN a.status='present' THEN 1 ELSE 0 END) AS present,SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent,SUM(CASE WHEN a.status='late' THEN 1 ELSE 0 END) AS late,SUM(CASE WHEN a.status='leave' THEN 1 ELSE 0 END) AS leave_count FROM attendance a WHERE ${clauses.join(" AND ")} GROUP BY a.attendance_date,a.class_name,a.section,a.subject ORDER BY a.attendance_date DESC LIMIT 100`,params);
  res.json({success:true,data:rows});
});

// Admin: teacher accounts and assignments
app.get("/api/admin/teachers",requireAdmin,(_req,res)=>res.json({success:true,data:queryAll("SELECT id,full_name,employee_id,email,subject,status,created_at FROM teacher_accounts ORDER BY id DESC")}));
app.post("/api/admin/teachers",requireAdmin,(req,res)=>{
  const {full_name,employee_id,email,password="Teacher@12345",subject="",status="active"}=req.body??{};
  if(!requireFields(req.body,["full_name","employee_id","email"])) return res.status(400).json({success:false,message:"Name, employee ID and email are required."});
  try{const result=insert("INSERT INTO teacher_accounts (full_name,employee_id,email,password_hash,subject,status) VALUES (?,?,?,?,?,?)",[full_name.trim(),employee_id.trim(),email.trim().toLowerCase(),bcrypt.hashSync(String(password),12),subject.trim(),status]);logActivity(req.admin.id,"created","teacher",result.lastInsertRowid);res.status(201).json({success:true,id:result.lastInsertRowid});}catch{res.status(409).json({success:false,message:"Employee ID or email already exists."});}
});
app.patch("/api/admin/teachers/:id",requireAdmin,(req,res)=>{
  const {full_name,employee_id,email,subject="",status="active",password}=req.body??{};
  if(!requireFields(req.body,["full_name","employee_id","email"])) return res.status(400).json({success:false,message:"Name, employee ID and email are required."});
  const fields=[full_name.trim(),employee_id.trim(),email.trim().toLowerCase(),subject.trim(),status];
  let sql="UPDATE teacher_accounts SET full_name=?,employee_id=?,email=?,subject=?,status=?";
  if(password){sql+=",password_hash=?";fields.push(bcrypt.hashSync(String(password),12));}
  sql+=" WHERE id=?";fields.push(req.params.id);
  try{const result=run(sql,fields);if(!result.changes)return res.status(404).json({success:false,message:"Teacher not found."});logActivity(req.admin.id,"updated","teacher",req.params.id);res.json({success:true});}catch{res.status(409).json({success:false,message:"Employee ID or email already exists."});}
});
app.delete("/api/admin/teachers/:id",requireAdmin,(req,res)=>{const result=run("DELETE FROM teacher_accounts WHERE id=?",[req.params.id]);if(!result.changes)return res.status(404).json({success:false,message:"Teacher not found."});logActivity(req.admin.id,"deleted","teacher",req.params.id);res.json({success:true});});
app.get("/api/admin/teachers/:id/classes",requireAdmin,(req,res)=>res.json({success:true,data:queryAll("SELECT id,class_name,section,subject FROM teacher_classes WHERE teacher_id=? ORDER BY class_name,section,subject",[req.params.id])}));
app.post("/api/admin/teachers/:id/classes",requireAdmin,(req,res)=>{const {class_name,section="",subject="All Subjects"}=req.body??{};if(!requireFields(req.body,["class_name"]))return res.status(400).json({success:false,message:"Class is required."});try{const result=insert("INSERT INTO teacher_classes (teacher_id,class_name,section,subject) VALUES (?,?,?,?)",[req.params.id,class_name.trim(),section.trim(),subject.trim()||"All Subjects"]);logActivity(req.admin.id,"assigned","teacher_class",result.lastInsertRowid);res.status(201).json({success:true,id:result.lastInsertRowid});}catch{res.status(409).json({success:false,message:"This class assignment already exists."});}});
app.delete("/api/admin/teachers/classes/:assignmentId",requireAdmin,(req,res)=>{const result=run("DELETE FROM teacher_classes WHERE id=?",[req.params.assignmentId]);if(!result.changes)return res.status(404).json({success:false,message:"Assignment not found."});logActivity(req.admin.id,"unassigned","teacher_class",req.params.assignmentId);res.json({success:true});});
app.get("/api/admin/attendance/summary",requireAdmin,(req,res)=>{const {from="",to="",class_name=""}=req.query;const clauses=[];const params=[];if(from){clauses.push("attendance_date>=?");params.push(from)}if(to){clauses.push("attendance_date<=?");params.push(to)}if(class_name){clauses.push("class_name=?");params.push(class_name)}const where=clauses.length?"WHERE "+clauses.join(" AND "):"";res.json({success:true,data:queryAll(`SELECT attendance_date,class_name,section,subject,COUNT(*) total,SUM(status='present') present,SUM(status='absent') absent,SUM(status='late') late,SUM(status='leave') leave_count FROM attendance ${where} GROUP BY attendance_date,class_name,section,subject ORDER BY attendance_date DESC LIMIT 200`,params)});});

app.use((_req,res) => {
  res.status(404).json({success:false,message:"API route not found"});
});


/* ===== PARENT PORTAL V5 ===== */

function requireParent(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return res.status(401).json({success:false,message:"Authentication required."});
  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      issuer:"sunshine-school",
      audience:"sunshine-school-parent"
    });
    if (payload.role !== "parent") throw new Error("Invalid role");
    req.parent = payload;
    next();
  } catch {
    return res.status(401).json({success:false,message:"Invalid or expired parent session."});
  }
}

function ensureParentPortal() {
  db.run(`CREATE TABLE IF NOT EXISTS parent_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS parent_students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    UNIQUE(parent_id, student_id)
  )`);

  const student = queryOne("SELECT id, full_name, admission_no, roll_no, class_name, section, guardian_name, phone FROM students ORDER BY id LIMIT 1");
  if (student) {
    const existing = queryOne("SELECT * FROM parent_accounts WHERE email=?", ["parent@adarsha.edu.in"]);
    if (!existing) {
      insert(
        "INSERT INTO parent_accounts (email,password_hash,name,phone,status) VALUES (?,?,?,?,?)",
        ["parent@adarsha.edu.in", bcrypt.hashSync("Parent@12345", 10), student.guardian_name || "Parent Account", student.phone || "", "active"]
      );
    }
    const parent = queryOne("SELECT id FROM parent_accounts WHERE email=?", ["parent@adarsha.edu.in"]);
    if (parent) {
      const link = queryOne("SELECT id FROM parent_students WHERE parent_id=? AND student_id=?", [parent.id, student.id]);
      if (!link) insert("INSERT INTO parent_students (parent_id,student_id) VALUES (?,?)", [parent.id, student.id]);
    }
  }
}

ensureParentPortal();
persistDatabase();

app.post("/api/auth/parent-login", (req,res) => {
  const {email="",password=""} = req.body ?? {};
  const parent = queryOne("SELECT * FROM parent_accounts WHERE email=?", [email.trim().toLowerCase()]);
  if (!parent || parent.status !== "active" || !bcrypt.compareSync(password,parent.password_hash)) {
    return res.status(401).json({success:false,message:"Invalid email or password."});
  }
  const token = jwt.sign(
    {id:parent.id,email:parent.email,role:"parent",name:parent.name},
    JWT_SECRET,
    {expiresIn:"8h",issuer:"sunshine-school",audience:"sunshine-school-parent"}
  );
  res.json({success:true,data:{token,parent:{id:parent.id,name:parent.name,email:parent.email,phone:parent.phone}}});
});

app.get("/api/parent/me", requireParent, (req,res) => {
  const parent = queryOne("SELECT id,name,email,phone,status,created_at FROM parent_accounts WHERE id=?", [req.parent.id]);
  if (!parent) return res.status(401).json({success:false,message:"Parent account not found."});
  res.json({success:true,data:parent});
});

app.get("/api/parent/students", requireParent, (req,res) => {
  const rows = query(
    `SELECT s.id,s.admission_no,s.roll_no,s.full_name,s.class_name,s.section,s.gender,s.date_of_birth,
            s.guardian_name,s.phone,s.address,s.photo_url,s.status
     FROM students s
     INNER JOIN parent_students ps ON ps.student_id=s.id
     WHERE ps.parent_id=?
     ORDER BY s.class_name,s.section,s.roll_no,s.full_name`, [req.parent.id]
  );
  res.json({success:true,data:rows});
});

app.get("/api/parent/attendance", requireParent, (req,res) => {
  const studentId = Number(req.query.student_id);
  const rows = query(
    `SELECT a.id,a.student_id,a.class_name,a.section,a.date,a.subject,a.status,a.remarks
     FROM attendance a
     INNER JOIN parent_students ps ON ps.student_id=a.student_id
     WHERE ps.parent_id=? AND a.student_id=?
     ORDER BY a.date DESC, a.id DESC`,
    [req.parent.id, studentId]
  );
  res.json({success:true,data:rows});
});

app.get("/api/parent/attendance/summary", requireParent, (req,res) => {
  const studentId = Number(req.query.student_id);
  const row = queryOne(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN a.status='present' THEN 1 ELSE 0 END) AS present,
       SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent,
       SUM(CASE WHEN a.status='late' THEN 1 ELSE 0 END) AS late,
       SUM(CASE WHEN a.status='leave' THEN 1 ELSE 0 END) AS leave
     FROM attendance a
     INNER JOIN parent_students ps ON ps.student_id=a.student_id
     WHERE ps.parent_id=? AND a.student_id=?`,
    [req.parent.id, studentId]
  );
  const total = Number(row?.total || 0);
  const present = Number(row?.present || 0);
  res.json({success:true,data:{
    total,present,absent:Number(row?.absent||0),late:Number(row?.late||0),leave:Number(row?.leave||0),
    percentage: total ? Math.round((present/total)*10000)/100 : 0
  }});
});


/* ===== ATTENDANCE REPORTS V6 ===== */

function attendanceDateRange(queryParams) {
  const today = new Date().toISOString().slice(0,10);
  const from = String(queryParams.from || "").trim() || today;
  const to = String(queryParams.to || "").trim() || from;
  return {from,to};
}

app.get("/api/admin/attendance/reports", requireAdmin, (req,res) => {
  const {from,to} = attendanceDateRange(req.query);
  const className = String(req.query.class_name || "").trim();
  const section = String(req.query.section || "").trim();
  const studentId = Number(req.query.student_id || 0);

  let where = "WHERE a.date BETWEEN ? AND ?";
  const params = [from,to];
  if (className) { where += " AND a.class_name=?"; params.push(className); }
  if (section) { where += " AND a.section=?"; params.push(section); }
  if (studentId) { where += " AND a.student_id=?"; params.push(studentId); }

  const rows = query(`
    SELECT a.id,a.student_id,a.class_name,a.section,a.date,a.subject,a.status,a.remarks,
           s.full_name,s.admission_no,s.roll_no
    FROM attendance a
    LEFT JOIN students s ON s.id=a.student_id
    ${where}
    ORDER BY a.date DESC, a.class_name, a.section, s.roll_no, s.full_name
  `, params);

  const total = rows.length;
  const present = rows.filter(x=>x.status==="present").length;
  const absent = rows.filter(x=>x.status==="absent").length;
  const late = rows.filter(x=>x.status==="late").length;
  const leave = rows.filter(x=>x.status==="leave").length;

  const byClass = {};
  for (const r of rows) {
    const key = `${r.class_name || "—"}-${r.section || "—"}`;
    if (!byClass[key]) byClass[key]={class_name:r.class_name||"",section:r.section||"",total:0,present:0,absent:0,late:0,leave:0,percentage:0};
    byClass[key].total++;
    if (r.status==="present") byClass[key].present++;
    if (r.status==="absent") byClass[key].absent++;
    if (r.status==="late") byClass[key].late++;
    if (r.status==="leave") byClass[key].leave++;
  }
  Object.values(byClass).forEach(x=>x.percentage=x.total?Math.round(x.present/x.total*10000)/100:0);

  res.json({success:true,data:{
    filters:{from,to,class_name:className,section,student_id:studentId||null},
    summary:{
      total,present,absent,late,leave,
      percentage:total?Math.round(present/total*10000)/100:0
    },
    by_class:Object.values(byClass),
    records:rows
  }});
});

app.get("/api/admin/attendance/students", requireAdmin, (_req,res) => {
  const rows=query(`SELECT id,full_name,admission_no,roll_no,class_name,section,status
                    FROM students ORDER BY class_name,section,roll_no,full_name`);
  res.json({success:true,data:rows});
});


/* ===== ACADEMIC MANAGEMENT V7 ===== */

function ensureAcademicManagementV7() {
  db.run(`CREATE TABLE IF NOT EXISTS academic_classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    display_order INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS academic_sections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    class_teacher_id INTEGER,
    capacity INTEGER NOT NULL DEFAULT 50,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(class_id,name)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS academic_subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    code TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS academic_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    section_id INTEGER NOT NULL,
    subject_id INTEGER NOT NULL,
    teacher_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(section_id,subject_id)
  )`);

  const defaults = ["VI","VII","VIII","IX","X","XI","XII"];
  defaults.forEach((name, index) => {
    const exists = queryOne("SELECT id FROM academic_classes WHERE name=?", [name]);
    if (!exists) insert("INSERT INTO academic_classes (name,display_order) VALUES (?,?)", [name,index+1]);
  });

  const subjects = [
    ["English","ENG"],["Mathematics","MATH"],["Science","SCI"],
    ["Social Science","SST"],["Computer Science","CS"],["Assamese","ASM"],
    ["Hindi","HIN"]
  ];
  subjects.forEach(([name,code]) => {
    const exists = queryOne("SELECT id FROM academic_subjects WHERE name=?", [name]);
    if (!exists) insert("INSERT INTO academic_subjects (name,code) VALUES (?,?)", [name,code]);
  });

  persistDatabase();
}
ensureAcademicManagementV7();

app.get("/api/admin/academic/classes", requireAdmin, (_req,res) => {
  const rows = query(`
    SELECT c.id,c.name,c.display_order,c.status,
           COUNT(DISTINCT s.id) AS section_count
    FROM academic_classes c
    LEFT JOIN academic_sections s ON s.class_id=c.id
    GROUP BY c.id
    ORDER BY c.display_order,c.name
  `);
  res.json({success:true,data:rows});
});

app.post("/api/admin/academic/classes", requireAdmin, (req,res) => {
  const {name="",display_order=0,status="active"} = req.body ?? {};
  if (!String(name).trim()) return res.status(400).json({success:false,message:"Class name is required."});
  try {
    const id = insert("INSERT INTO academic_classes (name,display_order,status) VALUES (?,?,?)",
      [String(name).trim(),Number(display_order)||0,status==="inactive"?"inactive":"active"]);
    res.status(201).json({success:true,data:queryOne("SELECT * FROM academic_classes WHERE id=?",[id])});
  } catch {
    res.status(409).json({success:false,message:"Class already exists."});
  }
});

app.patch("/api/admin/academic/classes/:id", requireAdmin, (req,res) => {
  const id=Number(req.params.id);
  const current=queryOne("SELECT * FROM academic_classes WHERE id=?",[id]);
  if(!current)return res.status(404).json({success:false,message:"Class not found."});
  const name=String(req.body?.name ?? current.name).trim();
  const displayOrder=Number(req.body?.display_order ?? current.display_order)||0;
  const status=req.body?.status==="inactive"?"inactive":"active";
  try {
    db.run("UPDATE academic_classes SET name=?,display_order=?,status=? WHERE id=?",[name,displayOrder,status,id]);
    persistDatabase();
    res.json({success:true,data:queryOne("SELECT * FROM academic_classes WHERE id=?",[id])});
  } catch {
    res.status(409).json({success:false,message:"Could not update class."});
  }
});

app.delete("/api/admin/academic/classes/:id", requireAdmin, (req,res) => {
  const id=Number(req.params.id);
  db.run("DELETE FROM academic_sections WHERE class_id=?",[id]);
  db.run("DELETE FROM academic_classes WHERE id=?",[id]);
  persistDatabase();
  res.json({success:true});
});

app.get("/api/admin/academic/sections", requireAdmin, (_req,res) => {
  const rows=query(`
    SELECT s.id,s.name,s.capacity,s.status,s.class_id,c.name AS class_name,
           s.class_teacher_id,
           COALESCE(t.name,t.full_name,"Not assigned") AS class_teacher,
           (SELECT COUNT(*) FROM students st
            WHERE st.class_name=c.name AND st.section=s.name) AS student_count
    FROM academic_sections s
    JOIN academic_classes c ON c.id=s.class_id
    LEFT JOIN teachers t ON t.id=s.class_teacher_id
    ORDER BY c.display_order,c.name,s.name
  `);
  res.json({success:true,data:rows});
});

app.post("/api/admin/academic/sections", requireAdmin, (req,res) => {
  const {class_id,name="",capacity=50,class_teacher_id=null,status="active"}=req.body??{};
  if(!Number(class_id)||!String(name).trim()) return res.status(400).json({success:false,message:"Class and section are required."});
  try {
    const id=insert(`INSERT INTO academic_sections (class_id,name,class_teacher_id,capacity,status) VALUES (?,?,?,?,?)`,
      [Number(class_id),String(name).trim().toUpperCase(),class_teacher_id?Number(class_teacher_id):null,Number(capacity)||50,status==="inactive"?"inactive":"active"]);
    persistDatabase();
    res.status(201).json({success:true,data:queryOne("SELECT * FROM academic_sections WHERE id=?",[id])});
  } catch {
    res.status(409).json({success:false,message:"This section already exists for the selected class."});
  }
});

app.patch("/api/admin/academic/sections/:id", requireAdmin, (req,res) => {
  const id=Number(req.params.id);
  const current=queryOne("SELECT * FROM academic_sections WHERE id=?",[id]);
  if(!current)return res.status(404).json({success:false,message:"Section not found."});
  const name=String(req.body?.name??current.name).trim().toUpperCase();
  const capacity=Number(req.body?.capacity??current.capacity)||50;
  const teacher=req.body?.class_teacher_id===null?null:(req.body?.class_teacher_id!==undefined?Number(req.body.class_teacher_id):current.class_teacher_id);
  const status=req.body?.status==="inactive"?"inactive":"active";
  db.run("UPDATE academic_sections SET name=?,capacity=?,class_teacher_id=?,status=? WHERE id=?",[name,capacity,teacher||null,status,id]);
  persistDatabase();
  res.json({success:true,data:queryOne("SELECT * FROM academic_sections WHERE id=?",[id])});
});

app.delete("/api/admin/academic/sections/:id", requireAdmin, (req,res) => {
  const id=Number(req.params.id);
  db.run("DELETE FROM academic_assignments WHERE section_id=?",[id]);
  db.run("DELETE FROM academic_sections WHERE id=?",[id]);
  persistDatabase();
  res.json({success:true});
});

app.get("/api/admin/academic/subjects", requireAdmin, (_req,res) => {
  res.json({success:true,data:query("SELECT * FROM academic_subjects ORDER BY name")});
});

app.post("/api/admin/academic/subjects", requireAdmin, (req,res) => {
  const {name="",code="",status="active"}=req.body??{};
  if(!String(name).trim())return res.status(400).json({success:false,message:"Subject name is required."});
  try {
    const id=insert("INSERT INTO academic_subjects (name,code,status) VALUES (?,?,?)",[String(name).trim(),String(code).trim().toUpperCase(),status==="inactive"?"inactive":"active"]);
    persistDatabase();
    res.status(201).json({success:true,data:queryOne("SELECT * FROM academic_subjects WHERE id=?",[id])});
  } catch {
    res.status(409).json({success:false,message:"Subject already exists."});
  }
});

app.patch("/api/admin/academic/subjects/:id", requireAdmin, (req,res) => {
  const id=Number(req.params.id);
  const current=queryOne("SELECT * FROM academic_subjects WHERE id=?",[id]);
  if(!current)return res.status(404).json({success:false,message:"Subject not found."});
  db.run("UPDATE academic_subjects SET name=?,code=?,status=? WHERE id=?",
    [String(req.body?.name??current.name).trim(),String(req.body?.code??current.code??"").trim().toUpperCase(),req.body?.status==="inactive"?"inactive":"active",id]);
  persistDatabase();
  res.json({success:true,data:queryOne("SELECT * FROM academic_subjects WHERE id=?",[id])});
});

app.delete("/api/admin/academic/subjects/:id", requireAdmin, (req,res) => {
  const id=Number(req.params.id);
  db.run("DELETE FROM academic_assignments WHERE subject_id=?",[id]);
  db.run("DELETE FROM academic_subjects WHERE id=?",[id]);
  persistDatabase();
  res.json({success:true});
});

app.get("/api/admin/academic/assignments", requireAdmin, (_req,res) => {
  const rows=query(`
    SELECT a.id,a.status,a.section_id,a.subject_id,a.teacher_id,
           c.name AS class_name,s.name AS section_name,
           sub.name AS subject_name,sub.code AS subject_code,
           COALESCE(t.name,t.full_name,"Unknown") AS teacher_name
    FROM academic_assignments a
    JOIN academic_sections s ON s.id=a.section_id
    JOIN academic_classes c ON c.id=s.class_id
    JOIN academic_subjects sub ON sub.id=a.subject_id
    LEFT JOIN teachers t ON t.id=a.teacher_id
    ORDER BY c.display_order,c.name,s.name,sub.name
  `);
  res.json({success:true,data:rows});
});

app.post("/api/admin/academic/assignments", requireAdmin, (req,res) => {
  const {section_id,subject_id,teacher_id,status="active"}=req.body??{};
  if(!Number(section_id)||!Number(subject_id)||!Number(teacher_id))
    return res.status(400).json({success:false,message:"Section, subject and teacher are required."});
  try {
    const id=insert("INSERT INTO academic_assignments (section_id,subject_id,teacher_id,status) VALUES (?,?,?,?)",
      [Number(section_id),Number(subject_id),Number(teacher_id),status==="inactive"?"inactive":"active"]);
    persistDatabase();
    res.status(201).json({success:true,data:queryOne("SELECT * FROM academic_assignments WHERE id=?",[id])});
  } catch {
    res.status(409).json({success:false,message:"That subject is already assigned to this section."});
  }
});

app.patch("/api/admin/academic/assignments/:id", requireAdmin, (req,res) => {
  const id=Number(req.params.id);
  const current=queryOne("SELECT * FROM academic_assignments WHERE id=?",[id]);
  if(!current)return res.status(404).json({success:false,message:"Assignment not found."});
  db.run("UPDATE academic_assignments SET section_id=?,subject_id=?,teacher_id=?,status=? WHERE id=?",
    [Number(req.body?.section_id??current.section_id),Number(req.body?.subject_id??current.subject_id),Number(req.body?.teacher_id??current.teacher_id),req.body?.status==="inactive"?"inactive":"active",id]);
  persistDatabase();
  res.json({success:true,data:queryOne("SELECT * FROM academic_assignments WHERE id=?",[id])});
});

app.delete("/api/admin/academic/assignments/:id", requireAdmin, (req,res) => {
  db.run("DELETE FROM academic_assignments WHERE id=?",[Number(req.params.id)]);
  persistDatabase();
  res.json({success:true});
});

app.get("/api/teacher/academic/classes", requireTeacher, (req,res) => {
  const rows=query(`
    SELECT DISTINCT c.id AS class_id,c.name AS class_name,
      s.id AS section_id,s.name AS section_name,
      sub.id AS subject_id,sub.name AS subject_name,sub.code AS subject_code
    FROM academic_assignments a
    JOIN academic_sections s ON s.id=a.section_id
    JOIN academic_classes c ON c.id=s.class_id
    JOIN academic_subjects sub ON sub.id=a.subject_id
    WHERE a.teacher_id=? AND a.status='active' AND s.status='active' AND c.status='active'
    ORDER BY c.display_order,c.name,s.name,sub.name
  `,[req.teacher.id]);
  res.json({success:true,data:rows});
});

app.use((err,_req,res,_next) => {
  console.error(err);
  res.status(500).json({success:false,message:"Internal server error"});
});

if (IS_PRODUCTION && JWT_SECRET === "development-only-secret") {
  console.error("JWT_SECRET must be configured in production.");
  process.exit(1);
}

app.listen(PORT, () => {
  console.log(`Sunshine School API: http://localhost:${PORT}`);
});
