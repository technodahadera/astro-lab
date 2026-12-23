# יומן משימות האסטרונאוט

פלטפורמת לוויה לשיעור **מערך מס׳ 11 – אסטרונומיה במעבדה** בחוג האסטרונומיה של טכנודע.

אתר סטטי (HTML/CSS/JS) ללא שלב בנייה. GitHub Pages מגיש את `main` / root:

- תלמידים: https://technodahadera.github.io/astro-lab/
- מורה: https://technodahadera.github.io/astro-lab/teacher.html
- חידון מנחה: https://technodahadera.github.io/astro-lab/quiz-host.html
- הצטרפות לחידון: https://technodahadera.github.io/astro-lab/quiz.html

## מבנה

- `index.html` — מסע התלמידים (5 משימות)
- `teacher.html` — דף מורה: מטרות, תשובות, בטיחות, סרטונים, QR, קישור לחידון
- `quiz-host.html` — מסך מנחה לחידון הסיכום (קוד משחק, QR, שאלות, פודיום)
- `quiz.html` — דף הצטרפות לתלמידים מהטלפון
- `js/data.js` — כל התוכן לעריכה
- `js/quiz-data.js` — 10 שאלות החידון
- `js/app.js` — לוגיקת התלמידים והתקדמות ב־localStorage
- `js/teacher.js` — דף המורה
- `js/quiz-host.js` / `js/quiz-player.js` — לוגיקת החידון החי
- `js/qrcode.js` — מחולל QR מקומי (MIT, Kazuhiko Arase)
- `js/mqtt.min.js` — לקוח MQTT לדפדפן (MIT)
- `img/` — איורי חומרים ושלבים (`m-*.png`, `s*-*.png`, `cover.png`, `badge.png`). אם קובץ חסר, מוצג אימוג׳י זוהר.

## חידון חי

החידון רץ בלי שרת משלנו: מסך המנחה והטלפונים מתחברים ב־MQTT מעל WSS לברוקרים ציבוריים (HiveMQ ו־EMQX). זה עובר בדרך כלל טוב יותר מ־WebRTC ברשת בית־ספר, כי מדובר בחיבור HTTPS/WSS רגיל ולא במעבר NAT. מגבלות: צריך אינטרנט פתוח; הברוקר ציבורי ולכן קוד המשחק הוא ההגנה היחידה; אם הרשת חוסמת WebSocket החידון לא יעבוד.

## הרצה מקומית

```bash
python3 -m http.server 8080
```

ואז לפתוח `http://localhost:8080/`.
