# V58 Demo Students

The server seeds six example students automatically on startup if their DEMO admission numbers do not already exist.

| Name | Admission No. | Class | Section |
|---|---|---:|---|
| Aarav Sharma | DEMO-001 | 1 | A |
| Ananya Das | DEMO-002 | 2 | A |
| Rahul Ahmed | DEMO-003 | 5 | B |
| Priya Sharma | DEMO-004 | 7 | A |
| Rohan Das | DEMO-005 | 8 | B |
| Sara Ahmed | DEMO-006 | 10 | A |

The seed is idempotent: restarting the server does not create duplicates.
These are clearly marked with DEMO admission numbers so they can be identified and removed later.
