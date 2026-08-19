# V58 Student Directory Upgrade

- Added six clearly labelled DEMO students with class, section, roll number, guardian name and phone.
- Search now updates on every keystroke without losing focus.
- The nested StudentsView was changed to direct rendering to prevent React remount/focus loss.
- Escape clears the search field.
- Demo records are idempotent and updated rather than duplicated on server restart.
