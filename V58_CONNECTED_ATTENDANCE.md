# V58 Connected Teacher Attendance

Teacher attendance is now connected to the same `attendance` table used by the student profile.

Demo teacher:
- Employee ID: T-001
- Email: teacher@adarsha.edu.in
- Password: Teacher@12345

The demo teacher is connected to the demo classes:
1-A, 2-A, 5-B, 7-A, 8-B, 10-A, and VI-A.

Flow:
Teacher Portal -> Attendance -> class roster -> mark Present/Absent/Late/Leave -> Save Attendance -> student profile Attendance Statistics updates from the same database records.

New APIs:
GET /api/teacher/attendance/v58
POST /api/teacher/attendance/v58/bulk
