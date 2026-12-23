# יומן משימות האסטרונאוט

פלטפורמת לוויה לשיעור **מערך מס׳ 19 – אסטרונומיה במעבדה** בחוג האסטרונומיה של טכנודע.

אתר סטטי (HTML/CSS/JS) ללא שלב בנייה. GitHub Pages מגיש את `main` / root:

- תלמידים: https://technodahadera.github.io/astro-lab/
- מורה: https://technodahadera.github.io/astro-lab/teacher.html

## מבנה

- `index.html` — מסע התלמידים (5 משימות)
- `teacher.html` — דף מורה: מטרות, תשובות, בטיחות, סרטונים, QR
- `js/data.js` — כל התוכן לעריכה
- `js/app.js` — לוגיקת התלמידים והתקדמות ב־localStorage
- `js/teacher.js` — דף המורה
- `js/qrcode.js` — מחולל QR מקומי (MIT, Kazuhiko Arase)
- `img/` — איורי חומרים ושלבים (`m-*.png`, `s*-*.png`, `cover.png`, `badge.png`). אם קובץ חסר, מוצג אימוג׳י זוהר.

## הרצה מקומית

```bash
python3 -m http.server 8080
```

ואז לפתוח `http://localhost:8080/`.
