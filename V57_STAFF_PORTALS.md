# V57 Staff Portal Upgrade — ₹0 Cost

## What changed

- The public website **Admin** button now opens a two-portal staff chooser:
  - **Clerk — Student Management**
  - **Teacher — Attendance System**
- Administrator access is preserved at `/admin/login`.
- Clerk authentication is isolated from administrator and teacher JWT audiences.
- Clerk can view, add, edit, and remove active student records through `/api/clerk/*`.
- Teacher portal now includes **Manage Students** for the teacher's assigned class and keeps the existing attendance workflow.
- Teacher can add/edit student details and mark students inactive; authorization is restricted to assigned classes.
- Ten idempotent demo students are seeded into **VI-A** for attendance/testing.
- Existing demo teacher is assigned to **VI-A / All Subjects**.
- No paid API, SaaS, or external service was added.

## Demo accounts

- Clerk: `clerk@adarsha.edu.in` / `Clerk@12345`
- Teacher: `teacher@adarsha.edu.in` / `Teacher@12345`
- Administrator: `admin@sunshinepublic.edu.in` / `Admin@12345`

These are development/demo credentials. Change them before production deployment.

## Main routes

- `/admin` — staff portal chooser
- `/clerk` — Clerk student management
- `/teacher` — Teacher attendance + class roster
- `/admin/login` — Administrator

## Zero-cost constraint

This upgrade uses the existing Node.js + Express + SQLite + React/Vite stack and does not introduce a paid dependency or paid service.
