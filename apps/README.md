# تطبيقات وصلّي المستقلة

مصدر Flutter مشترك يُبنى إلى ثلاثة تطبيقات Android مستقلة بمعرّفات حزم منفصلة: العميل (`com.smarthub.wasly.wasly_customer`)، المندوب (`com.smarthub.wasly.wasly_driver`)، والتاجر (`com.smarthub.wasly.wasly_merchant`).

يتم توليد مشاريع Android أثناء GitHub Actions وبناء APK Release لكل تطبيق. تعتمد التطبيقات على Supabase Publishable Key فقط وتخضع صلاحياتها لأدوار قاعدة البيانات. لا تضع مفاتيح service_role أو أي أسرار في تطبيقات الهاتف.
