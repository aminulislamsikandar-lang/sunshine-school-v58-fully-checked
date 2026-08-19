# V58 Student Profile System
Database-backed student profile, documents, academic history, achievements, remarks, activity timeline, results, attendance summary and fee history.

New tables:
- student_documents_v58
- student_academic_history_v58
- student_achievements_v58
- student_remarks_v58
- student_activity_v58

New admin APIs:
GET /api/admin/students/:id/profile-v58
POST /api/admin/students/:id/documents-v58
DELETE /api/admin/student-documents-v58/:id
POST /api/admin/students/:id/academic-history-v58
POST /api/admin/students/:id/achievements-v58
POST /api/admin/students/:id/remarks-v58
PATCH /api/admin/students/:id/profile-status-v58
