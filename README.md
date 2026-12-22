# طلعتنا

طلعتنا تجمع تنسيق الطلعة الأسبوعية في صفحة واحدة. فيها الموعد والمكان، ومين بيحضر، وإيش باقي من الأغراض، وألبوم للصور والمقاطع.

[افتح طلعتنا](https://our-gathering.vercel.app)

## كيف تستخدم طلعتنا؟

1. **أنشئ طلعة.** اختر «إنشاء طلعة جديدة» وحدد الموعد والمكان. تقدر تضيف رابط خرائط Google وتشارك رابط الطلعة في الواتساب.
2. **أكّد حضورك.** من صفحة الطلعة، اضغط «تأكيد الحضور»، اكتب اسمك، واختر «بحضر» أو «ما أقدر»، ثم احفظ ردّك. تقدر تضغط «إضافة ضيف» وتكتب اسمه عشان ينحسب مع الحضور مباشرة، بدون ما يتغيّر ردّك. تقدر أنت أو المنظّم تحذفون الضيف من قائمة الحضور.
3. **تكفّل بغرض.** افتح «المتبقي» واضغط «أتكفّل». تقدر تختار اسمًا من الحضور أو تكتبه يدويًا. إذا المطلوب أربع فرش وأخذت واحدة، تظل الثلاث الباقية متاحة للآخرين. ينتقل الغرض إلى «المكتملة» لما تتغطّى الكمية كلها.
4. **أضف الصور والمقاطع.** في «ألبوم الطلعة»، اضغط «إضافة صور أو مقاطع». افتح أي صورة أو مقطع واسحب يمين أو يسار للتنقّل بين الملفات، أو استخدم الأسهم.

اضغط على عدد الحضور عشان تشوف الردود من الأقدم للأحدث. يظهر بجانب كل اسم وقت الرد أو إضافة الضيف بتوقيت الرياض. تعديل الاسم يحفظ وقت الرد، وتغيير الرد يسجّل وقتًا جديدًا. إذا ما كان وقت الرد القديم محفوظًا، يظهر «الوقت غير مسجّل».

بعد انتهاء يوم الطلعة حسب توقيت الرياض، تظهر الطلعة في «الأرشيف» وتظل قائمة الحضور متاحة للعرض فقط. يتوقف تعديل الردود وإضافة الضيوف وحذفهم.

كل طلعة جديدة تبدأ بستة أغراض، واحد من كل غرض (ماي شرب، ماي غسيل وصابون، شاي، قهوة، حلا، اغراض الطبخ). يقدر أي زائر يضيف غرض أو دور من «قائمة الطلعة» بدون حساب، ويقدر يعدّل أي غرض أو دور أو يحذفه من زر **⋯** بجانبه.

الصفحة الرئيسية والطلعات وقوائم الحضور والألبومات متاحة لكل الزوار. إنشاء الطلعة وتأكيد الحضور والتكفّل بالأغراض متاح بدون حساب.

### إذا كنت منظّم الطلعة

- إذا نسخت قائمة طلعة سابقة، تنتقل الأغراض والأدوار بكمياتها وتبدأ التكفّلات من جديد. نضيف فقط اللي ينقصها من الأغراض الستة.
- لتوزيع غرض، اضغط **⋯** بجانبه واختر «تعيين مسؤول». تظهر أسماء اللي أكدوا بـ«بحضر»، وتقدر تكتب اسمًا آخر.
- استخدم نفس المتصفح اللي أنشأت منه الطلعة لتعديلها أو حذفها. المشاركون يقدرون يعدّلون ردودهم وتكفّلاتهم من المتصفح اللي استخدموه للتسجيل.

## Local development

Use Node.js 22. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. The local homepage starts with sample outings and organizer controls. To try the visitor experience, open an outing link directly in a private browsing window.

Local data is stored with PGlite in `.local-data/`, alongside uploaded files. Run `npm run build` to build the production frontend.

## Deploy on Vercel

The app uses React and Vite for the frontend, Vercel Functions for the API, PostgreSQL for gathering data, and Vercel Blob for album files.

1. **Import the GitHub repository** into Vercel and choose the **Vite** framework preset. [Vercel Git deployment guide](https://vercel.com/docs/git)
2. **Create a Neon database**, open **Connect**, and copy the pooled PostgreSQL connection string into the Vercel **Production** variable `DATABASE_URL`. The app creates its tables on the first request. [Neon connection guide](https://neon.com/docs/connect/connect-from-any-app)
3. **Connect a private Vercel Blob store** for photos and videos. On the storage connection, enable **Add a read-write token env var to this connection** and confirm that `BLOB_READ_WRITE_TOKEN` is set for Production. [Vercel Blob setup](https://vercel.com/docs/vercel-blob/using-blob-sdk#read-write-tokens)
4. **Deploy and check the app.** If the project was already deployed before adding the variables, redeploy it to apply them. Create an outing, open its link in a private window, confirm attendance, and open a test photo in the album. [Vercel redeployment guide](https://vercel.com/docs/deployments/managing-deployments#redeploy-a-project)

See [.env.example](.env.example) for the environment variable names. If you enable preview deployments, use a separate PostgreSQL database for them.
