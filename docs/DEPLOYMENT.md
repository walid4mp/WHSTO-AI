# دليل النشر

الترتيب: Supabase، ثم الخادم، ثم الويب، ثم الهاتف. النسخة المنشورة محدَّثة حتى الترحيل 16؛ خطوات التحديث التالي في قسم «تحديث نسخة منشورة».

## 1. Supabase

1. أنشئ مشروعاً جديداً مخصصاً لهذا التطبيق من <https://supabase.com/dashboard>.
2. طبّق قاعدة البيانات:

   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```

   لا تستخدم `supabase config push`: ملف الإعداد المحلي يحتوي عناوين `localhost`.

3. من **Authentication** في لوحة التحكم:

   | الإعداد | القيمة |
   |---|---|
   | Site URL | عنوان الويب، مثل `https://app.example.com` |
   | Redirect URLs | `https://app.example.com/**` و`whsto://**` |
   | Confirm email | مفعّل |
   | Email OTP length | 6 |
   | Minimum password length | 8، مع حروف وأرقام |
   | Secure password change وRequire current password | مفعّلان |
   | Leaked password protection | مفعّل إن أتاحته خطتك |

4. انسخ القوالب الثلاثة من `supabase/templates` إلى **Email Templates**: ‏Confirm signup وReset password وChange email. بدونها لن يصل رمز الأرقام الستة، ولن يستطيع أحد التسجيل.
5. اربط خدمة SMTP خاصة بك. بريد Supabase المدمج للتجربة فقط، وحدّه منخفض جداً.
6. من **API Keys** خذ `Project URL` والمفتاح Publishable والمفتاح Secret. الأخير للخادم وحده.

## 2. الخادم

أي مستضيف يشغّل Docker يصلح. من جذر المستودع:

```bash
docker build -f apps/api/Dockerfile -t whsto-api .
docker run -p 4000:4000 --env-file apps/api/.env whsto-api
```

| المتغير | مطلوب | ملاحظة |
|---|---|---|
| `SUPABASE_URL`، `SUPABASE_PUBLISHABLE_KEY`، `SUPABASE_SECRET_KEY` | نعم | |
| `CORS_ORIGINS` | نعم | عنوان الويب بالضبط، دون `/` في النهاية |
| `ANTHROPIC_API_KEY` | واحد على الأقل | النص والصور وPDF والبحث |
| `OPENAI_API_KEY` | مع السابق | احتياط للنص، ولازم للصوت |
| `GEMINI_API_KEY`، `GROQ_API_KEY`، `OPENROUTER_API_KEY` | تكفي بدل السابقين | خطط مجانية محدودة، انظر `AI_PROVIDERS.md` |
| `CLOUDFLARE_API_TOKEN`، `CLOUDFLARE_ACCOUNT_ID` | لا | لإنشاء الصور، ثم وافق على نموذج من صفحة الإدارة. انظر `AI_PROVIDERS.md` |
| `R2_BUCKET`، `R2_ACCESS_KEY_ID`، `R2_SECRET_ACCESS_KEY` | لا | لحفظ الملفات في Cloudflare R2، ومعها `CLOUDFLARE_ACCOUNT_ID`. انظر «التخزين في R2» |
| `TAVILY_API_KEY` | لا | مزود بحث بديل |
| `TRUST_PROXY` | غالباً `1` | عدد الوكلاء أمام الخادم. القيمة الخاطئة تفسد حدود المعدل |
| `EXPO_ACCESS_TOKEN` | لا | فقط عند تفعيل حماية الإشعارات في Expo |

تحقق: `GET /health` يعيد `{"status":"ok"}`، و`GET /v1/capabilities` يبين القدرات المتاحة فعلاً.

يُنشأ الفيديو داخل الخادم نفسه، قطعة واحدة في كل مرة. بلغت ذاكرة FFmpeg في القياس نحو 200 ميغابايت، فوق ذاكرة الخادم. على خطة Render المجانية (512 ميغابايت وعُشر معالج) قد يستغرق الفيديو عدة دقائق، والتخزين المجاني في Supabase محدود بغيغابايت واحد، وكل فيديو يُحفظ مرتين: الأصل الخاص والنسخة ذات العلامة.

### التخزين في R2

دون إعداد تُحفظ الملفات في Supabase Storage. للانتقال إلى Cloudflare R2:

1. أنشئ حاوية خاصة (Private) في R2، ولا تفعّل لها أي عنوان عام.
2. أنشئ R2 API token بصلاحية Object Read & Write لهذه الحاوية وحدها، وضع القيم في متغيرات الخادم أعلاه.
3. أضف سياسة CORS للحاوية تسمح بطريقة `GET` من عنوان الويب.
4. ابنِ الويب مع `NEXT_PUBLIC_FILES_URL=https://<account id>.r2.cloudflarestorage.com`، وإلا حجبت سياسة الأمان الصور.

الملفات الجديدة تذهب إلى R2، والقديمة تبقى في مكانها وتعمل. لا تحذف المفاتيح بعد ذلك: الملفات المحفوظة في R2 تحتاجها. اختُبر المحوّل على خادم S3 المحلي في Supabase، ولم يُختبر على حساب Cloudflare حقيقي.

عامل التذكيرات والإشعارات يعمل داخل الخادم كل 15 ثانية، وتشغيل أكثر من نسخة آمن. إن كان المستضيف يوقف الخدمة عند الخمول، كالخطة المجانية في Render، تتأخر التذكيرات حتى تستيقظ. للتشغيل الجاد اختر خطة لا تنام.

## 3. الويب

```bash
docker build -f apps/web/Dockerfile \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co \
  --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable> \
  --build-arg NEXT_PUBLIC_API_URL=https://api.example.com \
  -t whsto-web .
docker run -p 3000:3000 whsto-web
```

القيم الثلاث عامة وتدخل في كود المتصفح وقت البناء، لذا أعد البناء بعد تغييرها. يصلح أيضاً Vercel: اجعل Root Directory‏ `apps/web` وأضف المتغيرات نفسها.

### Render

`render.yaml` يصف الخدمتين على الخطة المجانية مع إيقاف النشر التلقائي. من لوحة Render: **New > Blueprint**، ثم اختر المستودع وأدخل القيم. إن لم يكن عنوان الخادم معروفاً بعد، انشر الخادم أولاً ثم ضع عنوانه للويب وأعد بناءه.

### داخل مجلد من موقع آخر

يمكن بناء الويب كملفات ثابتة تعمل من مجلد في موقع قائم، مثل `https://whsto.com/ai/` على GitHub Pages:

```bash
SITE_BASE=/ai \
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co \
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable> \
NEXT_PUBLIC_API_URL=https://api.example.com \
npm run build:site
```

1. انسخ محتوى `apps/web/out` إلى المجلد `ai` في الموقع. يحتاج GitHub Pages إلى ملف `.nojekyll` حتى يقدّم المجلد `_next`.
2. أضف نطاق الموقع دون المجلد إلى `CORS_ORIGINS` في الخادم، مثل `https://whsto.com`.
3. أضف `https://whsto.com/ai/**` إلى Redirect URLs في Supabase.

لاختبار هذه النسخة: `SITE_BASE=/ai npm run test:e2e -w @whsto/web` بعد بنائها بالقيم المحلية.

## 4. الهاتف

تحتاج حساب Expo مجانياً. نفّذ من `apps/mobile`:

```bash
npm install -g eas-cli
eas login
eas init                       # يضيف projectId إلى app.json
```

أضف القيم العامة الثلاث لبيئتي `preview` و`production`. ‏Android يرفض `http` في النسخ النهائية، فاستخدم `https`:

```bash
eas env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co
eas env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value <publishable>
eas env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_API_URL --value https://api.example.com
```

### Android

```bash
eas build -p android --profile preview      # ملف APK للتجربة المباشرة
eas build -p android --profile production   # ملف AAB لمتجر Google Play
```

بديل محلي دون EAS، ويحتاج Android Studio: ‏`npx expo prebuild -p android` ثم `cd android && ./gradlew assembleRelease`. هذا يوقّع بمفتاح التطوير، فلا يصلح للمتجر.

### iOS

يلزم اشتراك Apple Developer المدفوع. بناء EAS لا يحتاج جهاز Mac:

```bash
eas device:create                           # تسجيل أجهزة التجربة
eas build -p ios --profile preview
eas build -p ios --profile production
eas submit -p ios                           # إلى TestFlight
```

### الإشعارات

- **دون إعداد:** يجدول الهاتف التذكيرات بنفسه. التذكير المضاف من الويب يُجدول عند فتح التطبيق.
- **مع Push:** بعد `eas init` يسجل التطبيق نفسه لدى الخادم. أضف مفتاح FCM V1 لـ Android ومفتاح APNs لـ iOS عبر `eas credentials`، وملف `google-services.json` عبر `android.googleServicesFile`. ما دام `projectId` موجوداً يعتمد التطبيق على Push وحده، فأكمل هذه الخطوة قبل توزيعه.

## 5. قبل فتح التطبيق للجميع

1. جرّب كل قدرة بمفاتيح حقيقية: محادثة، صورة، PDF، بحث، صوت.
2. راجع أسماء النماذج وأسعارها في جدول `ai_model_catalog`، خصوصاً أسعار OpenAI وTavily.
3. اضبط `daily_budget_usd` في `app_settings`، وهو الآن 10 دولارات يومياً لكل المستخدمين معاً، وحدود المستخدم في `usage_limits`.
4. ضع حد إنفاق لدى كل مزود أيضاً.
5. انشر سياسة خصوصية وشروط استخدام. المتاجر تطلبها.
6. فعّل نسخ Supabase الاحتياطية وجرّب الاستعادة.

## التراجع

- **الكود:** أعد نشر الصورة السابقة.
- **قاعدة البيانات:** أضف ترحيلاً جديداً يصحح السابق، ولا تعدّل ترحيلاً طُبّق.
- **نموذج معطّل:** اجعل `enabled = false` في `ai_model_catalog`. يسري خلال دقيقة دون نشر.

## تحديث نسخة منشورة

بهذا الترتيب، لأن الخادم الجديد يحتاج الجداول الجديدة، والواجهة الجديدة تحتاج الخادم الجديد:

1. خذ نسخة احتياطية من قاعدة البيانات، ثم `npx supabase db push`.
2. انشر الخادم، وتأكد من `/health` و`/v1/capabilities` و`/v1/app`.
3. انشر الويب، ثم الموقع إن كان يضم نسخة ثابتة.
4. سمِّ المالك الأول مرة واحدة كما في [دليل الإدارة](ADMIN_GUIDE.md).
5. ابنِ تطبيق الهاتف بالإصدار الجديد. الإصدارات القديمة تبقى تعمل.

ملفات الترحيل تضيف ولا تحذف بيانات المستخدمين.

الترحيلات من 7 إلى 16 طُبقت على الإنتاج عبر أداة Supabase، فسُجلت هناك بأرقام وقت التطبيق لا بأرقام الملفات (الأسماء نفسها). قبل أول `db push` لاحق وفّق السجل، وإلا حاول الأمر تطبيقها ثانية: `npx supabase migration list` لعرض الأرقام، ثم `npx supabase migration repair --status reverted <أرقام الإنتاج>` و`npx supabase migration repair --status applied <أرقام الملفات>`. يعدّل ذلك السجل وحده، لا الجداول.
