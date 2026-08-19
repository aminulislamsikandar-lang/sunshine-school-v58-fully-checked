# V58 Fees Receipt System
Added persistent fee payment and receipt generation.

API:
- GET /api/admin/students/:id/fees-v58
- POST /api/admin/students/:id/fees-v58
- GET /api/admin/fee-receipts-v58/:receiptNo

Receipt fields:
receipt number, student, admission number, class/section, fee type, academic year, amount, payment date, payment mode, reference number and remarks.

Receipt is printable from the browser and fee payments are connected to the student's profile/activity history.
