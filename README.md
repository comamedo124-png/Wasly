# منصة وصلّي للتوصيل السريع (MVP + Full System)

منصة ويب متكاملة للتوصيل السريع (عميل + مندوب + لوحة تحكم إدارة) جاهزة للرفع على **GitHub** والنشر مباشرة على **GitHub Pages** أو **Vercel**.

## محتويات المشروع
- `index.html`: التطبيق الكامل (واجهة العملاء، السلة، الكوبونات، بوابة المندوب، لوحة الإدارة، وربط Supabase).
- `supabase_schema.sql`: كود إنشاء قاعدة البيانات في **Supabase (PostgreSQL)**.
- `manifest.json`: ملف إعدادات تطبيق الويب التقدمي (PWA).

## رموز الدخول الافتراضية للتجربة
- **لوحة الإدارة:** `1234`
- **بوابة المندوب / الطيار:** `0000`
- **أكواد الخصم الجاهزة:** `WELCOME10` (خصم 10%)، `FREE` (توصيل مجاني).

## خطوات الرفع على GitHub والنشر
1. أنشئ Repository جديد على GitHub.
2. ارفع الملفات الموجودة في هذا المجلد (`index.html`, `manifest.json`, `supabase_schema.sql`, `README.md`).
3. فعّل **GitHub Pages** من `Settings -> Pages` واختر الفرع `main` ثم `Save` — أو اربط المستودع مباشرة بـ **Vercel**.
4. لتفعيل الباك إند الحقيقي: نفّذ `supabase_schema.sql` داخل **SQL Editor** في Supabase، ثم أدخل `Project URL` و `Anon Public Key` من تبويب **الإدارة -> ربط Supabase**.
