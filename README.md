# WHSTO AI

مساعد ذكاء اصطناعي شخصي للويب وAndroid وiOS، بالعربية والإنجليزية والفرنسية: محادثة، صوت، فهم الصور والملفات، بحث بمصادر، استوديو كتابة، مهام، تذكيرات، وإجراءات لا تُنفَّذ إلا بموافقتك.

## الحالة

| الجزء | الحالة |
|---|---|
| الويب والخادم وقاعدة البيانات | يعمل محلياً ومختبَر آلياً، ولم يُنشر بعد |
| تطبيق الهاتف | الكود كامل ويُبنى JavaScript للمنصتين، وشاشاته مختبرة في متصفح. لم يُبنَ APK أو IPA ولم يُجرَّب على جهاز |
| مزودو الذكاء الاصطناعي | التكامل مكتوب، واختُبر بمحاكٍ واستجابات مسجلة. لم يُختبر أي اتصال حقيقي لعدم وجود مفاتيح |

## المكونات

```
apps/web       الويب: Next.js
apps/mobile    الهاتف: Expo / React Native
apps/api       الخادم: Fastify، موجّه النماذج، عامل التذكيرات
packages/core  المشترك: التصميم، الترجمات، المخططات، عميل API، خطافات React
packages/mascot  شخصية WHSTO AI: النموذج ثلاثي الأبعاد وحركاته ومحرّكها وصورها
supabase       قاعدة البيانات وسياسات RLS وقوالب البريد
```

## التشغيل المحلي

المتطلبات: Node 22.18 أو أحدث، وDocker يعمل.

```bash
npm install
npm run db:start                  # يشغّل Supabase محلياً
npx supabase status -o env        # يعرض API_URL وPUBLISHABLE_KEY وSECRET_KEY

cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

ضع القيم التي ظهرت في الملفين. في `apps/api/.env` اختر أحد أمرين:

- `GEMINI_API_KEY` (له خطة مجانية) أو `ANTHROPIC_API_KEY` أو `OPENAI_API_KEY` لردود حقيقية.
- `AI_MOCK=true` لردود محاكاة واضحة. تظهر لافتة "وضع الاختبار" في التطبيق.

ثم شغّل كلاً منهما في نافذة:

```bash
npm run dev:api      # http://localhost:4000
npm run dev:web      # http://localhost:3000
```

رسائل البريد المحلية (رموز التحقق) تظهر في <http://127.0.0.1:54324>.

### الهاتف

انسخ `apps/mobile/.env.example` إلى `apps/mobile/.env`، وضع عنوان حاسوبك على الشبكة بدلاً من `localhost`، ثم:

```bash
npm run android -w @whsto/mobile   # يحتاج Android Studio
npm run ios -w @whsto/mobile       # يحتاج جهاز Mac وXcode
```

بناء APK وiOS موضح في [دليل النشر](docs/DEPLOYMENT.md).

## الفحوصات

```bash
npm run check              # الأنواع وESLint واختبارات الوحدة
npm run test:integration   # يحتاج db:start
npm run build:web && npm run export:web -w @whsto/mobile
npm run test:e2e           # الويب ثم شاشات الهاتف؛ يحتاج Playwright
```

## التوثيق

| الملف | المحتوى |
|---|---|
| [DEPLOYMENT](docs/DEPLOYMENT.md) | ربط Supabase، نشر الويب والخادم، بناء APK وiOS |
| [REPORT](docs/REPORT.md) | تقرير التنفيذ: ما يعمل وما لم يُختبر |
| [PRD](docs/PRD.md) | المنتج ونطاقه |
| [SYSTEM_ARCHITECTURE](docs/SYSTEM_ARCHITECTURE.md) | البنية وتدفق الطلبات |
| [DATABASE](docs/DATABASE.md) | الجداول والصلاحيات |
| [API](docs/API.md) | نقاط الخادم |
| [AI_PROVIDERS](docs/AI_PROVIDERS.md) | التوجيه والتكلفة وإضافة مزود |
| [PAYMENTS](docs/PAYMENTS.md) | الباقات والرصيد وتفعيل الدفع |
| [ADMIN_GUIDE](docs/ADMIN_GUIDE.md) | دليل لوحة الإدارة |
| [SECURITY](docs/SECURITY.md) | نموذج الحماية وما بقي |
| [UI_UX_GUIDE](docs/UI_UX_GUIDE.md) | نظام التصميم |
| [TESTING](docs/TESTING.md) | الاختبارات وما لا تغطيه |
| [ROADMAP](docs/ROADMAP.md) | المتبقي قبل الإطلاق وبعده |
