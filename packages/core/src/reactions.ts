import type { Locale } from './types.ts';

type Text = Record<Locale, string>;
interface Entry {
  /** The first one stands for the reaction; the others are recognized as well. */
  emoji: readonly string[];
  name: Text;
  /** A few words it can say aloud. */
  say: Text;
  /** What people call it, normalized as in `plain` below. */
  words: readonly string[];
}

/**
 * Every reaction of the WHSTO AI character. This is the only list: people, the AI and the interface can ask for these
 * and nothing else. How each one looks and sounds is in packages/mascot/src/states.ts, which must cover all of them.
 */
export const REACTIONS = {
  laugh: { emoji: ['😂', '😆', '😄', '😁', '😹'], name: { ar: 'ضحك', en: 'Laugh', fr: 'Rire' }, say: { ar: 'هاهاها! أضحكتني!', en: 'Ha ha ha! Good one!', fr: 'Ha ha ha ! Elle est bonne !' },
    words: ['laugh', 'laughing', 'laughter', 'giggle', 'lol', 'haha', 'اضحك', 'ضحك', 'ضاحك', 'الضاحك', 'يضحك', 'هههه', 'ههههه', 'rire', 'rigole', 'ris', 'rieur', 'mdr'] },
  roll: { emoji: ['🤣'], name: { ar: 'ضحك على الأرض', en: 'Roll with laughter', fr: 'Se rouler de rire' }, say: { ar: 'لا أستطيع التوقف عن الضحك!', en: 'I can\'t stop laughing!', fr: 'Je n\'arrive plus à m\'arrêter !' },
    words: ['roll', 'rolling', 'rofl', 'roll with laughter', 'rolling with laughter', 'roll on the floor', 'fall down laughing', 'اضحك على الارض', 'تدحرج', 'تدحرج من الضحك', 'roule toi par terre', 'roule de rire'] },
  sob: { emoji: ['😭'], name: { ar: 'بكاء شديد', en: 'Cry', fr: 'Pleurer' }, say: { ar: 'هذا محزن جداً!', en: 'This is so sad!', fr: 'C\'est trop triste !' },
    words: ['cry', 'crying', 'sob', 'weep', 'cry loudly', 'ابك', 'ابكي', 'بكاء', 'باكي', 'الباكي', 'يبكي', 'pleure', 'pleurer', 'pleurs', 'pleurant'] },
  tear: { emoji: ['😢', '😥', '😿', '☹', '🙁', '😞', '😔', '💔'], name: { ar: 'حزن', en: 'Sad', fr: 'Triste' }, say: { ar: 'أنا حزين معك.', en: 'That makes me sad too.', fr: 'Ça me rend triste aussi.' },
    words: ['sad', 'sadness', 'unhappy', 'tears', 'احزن', 'حزين', 'الحزين', 'حزن', 'زعلان', 'دموع', 'triste', 'tristesse', 'larmes'] },
  angry: { emoji: ['😡', '😠', '🤬', '💢', '😤'], name: { ar: 'غضب', en: 'Angry', fr: 'En colère' }, say: { ar: 'أنا غاضب الآن!', en: 'I am angry now!', fr: 'Je suis fâché !' },
    words: ['angry', 'anger', 'mad', 'furious', 'اغضب', 'غاضب', 'الغاضب', 'غضب', 'غضبان', 'معصب', 'colere', 'en colere', 'fache', 'fache toi', 'furieux'] },
  heartEyes: { emoji: ['😍', '😻'], name: { ar: 'عيون قلوب', en: 'Heart eyes', fr: 'Yeux en cœur' }, say: { ar: 'يا له من شيء رائع!', en: 'I love it!', fr: 'J\'adore !' },
    words: ['heart eyes', 'heart eye', 'in love', 'fall in love', 'عيون قلوب', 'عيون القلوب', 'قلوب في عينيك', 'yeux en coeur', 'yeux coeur', 'amoureux', 'tombe amoureux'] },
  adore: { emoji: ['🥰', '😊', '☺'], name: { ar: 'حنان', en: 'Affection', fr: 'Tendresse' }, say: { ar: 'أنت لطيف جداً.', en: 'You are so kind.', fr: 'Tu es adorable.' },
    words: ['affection', 'affectionate', 'adore', 'tender', 'حنان', 'حنون', 'لطيف', 'مودة', 'tendresse', 'affectueux'] },
  kiss: { emoji: ['😘', '😗', '😙', '😚', '💋'], name: { ar: 'قبلة', en: 'Blow a kiss', fr: 'Bisou' }, say: { ar: 'مواه! هذه لك.', en: 'Mwah! That one is for you.', fr: 'Mouah ! C\'est pour toi.' },
    words: ['kiss', 'blow a kiss', 'blow me a kiss', 'kisses', 'قبلة', 'بوسة', 'قبلة طائرة', 'قبلني', 'bisou', 'bisous', 'baiser', 'fais un bisou'] },
  cool: { emoji: ['😎', '🕶'], name: { ar: 'رائق', en: 'Cool', fr: 'Cool' }, say: { ar: 'كل شيء تحت السيطرة.', en: 'Stay cool.', fr: 'On reste cool.' },
    words: ['cool', 'be cool', 'sunglasses', 'put on your sunglasses', 'رائق', 'كول', 'البس النظارة', 'النظارة', 'نظارة', 'lunettes', 'mets tes lunettes', 'classe'] },
  ponder: { emoji: ['🤔', '🧐', '💭'], name: { ar: 'تفكير', en: 'Think', fr: 'Réfléchir' }, say: { ar: 'دعني أفكر.', en: 'Let me think.', fr: 'Laisse-moi réfléchir.' },
    words: ['think', 'thinking', 'ponder', 'فكر', 'تفكير', 'المفكر', 'يفكر', 'reflechis', 'reflechir', 'pense', 'pensif'] },
  doze: { emoji: ['😴', '😪', '💤', '🥱'], name: { ar: 'نوم', en: 'Sleep', fr: 'Dormir' }, say: { ar: 'تصبح على خير.', en: 'Good night.', fr: 'Bonne nuit.' },
    words: ['sleep', 'sleeping', 'go to sleep', 'sleepy', 'nap', 'take a nap', 'نم', 'نام', 'نوم', 'نائم', 'اذهب للنوم', 'اذهب الى النوم', 'dors', 'dormir', 'va dormir', 'endors toi', 'sieste'] },
  shock: { emoji: ['😱', '😨', '😮', '😲', '🤯', '😳'], name: { ar: 'صدمة', en: 'Shocked', fr: 'Choqué' }, say: { ar: 'مستحيل!', en: 'No way!', fr: 'Pas possible !' },
    words: ['shock', 'shocked', 'scream', 'scared', 'surprised', 'be surprised', 'صدمة', 'مصدوم', 'المصدوم', 'مندهش', 'اندهش', 'خائف', 'choque', 'choc', 'surpris', 'effraye', 'peur'] },
  party: { emoji: ['🥳', '🎉', '🎊', '🎂', '🎆'], name: { ar: 'احتفال', en: 'Celebrate', fr: 'Fêter' }, say: { ar: 'هيا نحتفل!', en: 'Let\'s celebrate!', fr: 'On fait la fête !' },
    words: ['celebrate', 'celebration', 'celebrating', 'party', 'congratulations', 'congrats', 'fireworks', 'confetti', 'احتفل', 'احتفال', 'لنحتفل', 'حفلة', 'مبروك', 'العاب نارية', 'fete', 'fais la fete', 'celebre', 'felicitations', 'feux d artifice', 'confettis'] },
  hug: { emoji: ['🤗', '🫂'], name: { ar: 'عناق', en: 'Hug', fr: 'Câlin' }, say: { ar: 'تعال، هذا عناق كبير لك.', en: 'Come here, big hug!', fr: 'Viens, gros câlin !' },
    words: ['hug', 'hugs', 'big hug', 'hug me', 'cuddle', 'حضن', 'عناق', 'احضني', 'احضنني', 'عانقني', 'calin', 'gros calin', 'calins', 'enlace moi', 'fais un calin'] },
  plead: { emoji: ['🥺'], name: { ar: 'توسّل', en: 'Plead', fr: 'Supplier' }, say: { ar: 'أرجوك!', en: 'Pretty please?', fr: 'S\'il te plaît ?' },
    words: ['plead', 'pleading', 'beg', 'puppy eyes', 'cute', 'be cute', 'توسل', 'ترجاني', 'بريء', 'supplie', 'supplier', 'yeux doux', 'mignon'] },
  smirk: { emoji: ['😏', '😉', '😜', '😋'], name: { ar: 'ابتسامة ماكرة', en: 'Smirk', fr: 'Sourire en coin' }, say: { ar: 'أعرف شيئاً لا تعرفه.', en: 'I know something you don\'t.', fr: 'Je sais quelque chose que tu ignores.' },
    words: ['smirk', 'smirking', 'playful', 'playful smile', 'wink', 'ابتسامة ماكرة', 'ماكر', 'مشاكس', 'اغمز', 'غمزة', 'sourire en coin', 'malicieux', 'clin d oeil'] },
  eyeRoll: { emoji: ['🙄', '😒', '😑'], name: { ar: 'تقليب العينين', en: 'Roll eyes', fr: 'Lever les yeux' }, say: { ar: 'حقاً؟', en: 'Really?', fr: 'Sérieusement ?' },
    words: ['eye roll', 'roll your eyes', 'eye rolling', 'rolling eyes', 'bored', 'قلب عينيك', 'تقليب العينين', 'ملل', 'leve les yeux', 'leve les yeux au ciel', 'yeux au ciel', 'blase'] },
  starry: { emoji: ['🤩', '⭐', '🌟'], name: { ar: 'انبهار', en: 'Star-struck', fr: 'Émerveillé' }, say: { ar: 'مذهل!', en: 'Amazing!', fr: 'Incroyable !' },
    words: ['excited', 'be excited', 'star struck', 'starstruck', 'amazed', 'stars', 'star', 'jump', 'متحمس', 'تحمس', 'منبهر', 'نجوم', 'نجمة', 'اقفز', 'excite', 'emerveille', 'etoiles', 'etoile', 'saute'] },
  greet: { emoji: ['👋', '🙋'], name: { ar: 'تلويح', en: 'Wave', fr: 'Saluer' }, say: { ar: 'أهلاً!', en: 'Hello there!', fr: 'Salut !' },
    words: ['wave', 'waving', 'wave at me', 'say hi', 'say hello', 'لوح', 'لوح لي', 'سلم', 'سلم علي', 'تلويح', 'fais coucou', 'coucou', 'salue', 'salue moi'] },
  love: { emoji: ['❤', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💖', '💕', '💗', '💓', '💞', '💝', '🫶', '♥'], name: { ar: 'قلب', en: 'Heart', fr: 'Cœur' }, say: { ar: 'هذا القلب لك.', en: 'This heart is for you.', fr: 'Ce cœur est pour toi.' },
    words: ['heart', 'hearts', 'love', 'قلب', 'قلبا', 'قلوب', 'حب', 'coeur', 'coeurs', 'amour'] },
  fire: { emoji: ['🔥', '💪'], name: { ar: 'حماس ناري', en: 'On fire', fr: 'En feu' }, say: { ar: 'نحن في القمة!', en: 'We are on fire!', fr: 'On est en feu !' },
    words: ['fire', 'on fire', 'flames', 'power', 'power up', 'نار', 'حماس', 'اشتعل', 'قوة', 'feu', 'en feu', 'flammes'] },
  approve: { emoji: ['👍', '👌'], name: { ar: 'موافقة', en: 'Thumbs up', fr: 'Pouce levé' }, say: { ar: 'ممتاز!', en: 'Sounds great!', fr: 'Parfait !' },
    words: ['thumbs up', 'thumb up', 'approve', 'like', 'اعجاب', 'لايك', 'موافق', 'ابهام للاعلى', 'pouce leve', 'pouce en l air', 'approuve'] },
  disapprove: { emoji: ['👎'], name: { ar: 'رفض', en: 'Thumbs down', fr: 'Pouce baissé' }, say: { ar: 'لا يعجبني ذلك.', en: 'I don\'t like that.', fr: 'Je n\'aime pas ça.' },
    words: ['thumbs down', 'thumb down', 'disapprove', 'dislike', 'عدم اعجاب', 'ديسلايك', 'ارفض', 'ابهام للاسفل', 'pouce baisse', 'pouce en bas', 'desapprouve'] },
  clap: { emoji: ['👏', '🙌'], name: { ar: 'تصفيق', en: 'Clap', fr: 'Applaudir' }, say: { ar: 'أحسنت!', en: 'Bravo!', fr: 'Bravo !' },
    words: ['clap', 'clapping', 'applaud', 'applause', 'clap your hands', 'bravo', 'صفق', 'تصفيق', 'صفق لي', 'applaudis', 'applaudir', 'applaudissements', 'tape des mains'] },
  dance: { emoji: ['💃', '🕺', '🎵', '🎶', '🪩'], name: { ar: 'رقص', en: 'Dance', fr: 'Danser' }, say: { ar: 'هيا نرقص!', en: 'Let\'s dance!', fr: 'On danse !' },
    words: ['dance', 'dancing', 'ارقص', 'رقص', 'رقصة', 'danse', 'danser', 'danse pour moi'] },
  throwRock: { emoji: ['🪨'], name: { ar: 'رمي حجر كرتوني', en: 'Throw a cartoon rock', fr: 'Lancer un caillou' }, say: { ar: 'خذ هذه! إنها من الإسفنج.', en: 'Take that! It is only foam.', fr: 'Prends ça ! C\'est de la mousse.' },
    words: ['throw a rock', 'throw rock', 'throw a stone', 'throw rocks', 'rock', 'ارم حجرا', 'ارم حجر', 'ارمي حجر', 'رمي حجر', 'حجر', 'lance un caillou', 'lance une pierre', 'jette une pierre', 'caillou'] },
  blaster: { emoji: ['🔫'], name: { ar: 'مسدس فقاعات', en: 'Bubble blaster', fr: 'Pistolet à bulles' }, say: { ar: 'فقاعات! بيو بيو!', en: 'Bubbles! Pew pew!', fr: 'Des bulles ! Piou piou !' },
    words: ['blaster', 'bubble blaster', 'toy blaster', 'laser', 'shoot', 'shoot bubbles', 'bubbles', 'مسدس فقاعات', 'مسدس لعبة', 'فقاعات', 'ليزر', 'اطلق الليزر', 'اطلق فقاعات', 'pistolet a bulles', 'bulles', 'tire des bulles'] },
  jealous: { emoji: ['😾', '🙎', '🙅'], name: { ar: 'غيرة مرحة', en: 'Playfully jealous', fr: 'Jaloux pour rire' }, say: { ar: 'همف! ومن هذا الآخر؟', en: 'Hmph! And who is that other one?', fr: 'Pff ! Et c\'est qui, l\'autre ?' },
    words: ['jealous', 'be jealous', 'jealousy', 'pout', 'sulk', 'cross your arms', 'turn away', 'غيور', 'غيورا', 'غيرة', 'غر', 'غار', 'اعقد ذراعيك', 'اكتف يديك', 'ادر ظهرك', 'jaloux', 'jalousie', 'boude', 'croise les bras', 'tourne toi'] },
  stamp: { emoji: ['🦶', '👣'], name: { ar: 'دبدبة بالقدمين', en: 'Stomp', fr: 'Taper du pied' }, say: { ar: 'لا لا لا!', en: 'No, no, no!', fr: 'Non, non, non !' },
    words: ['stomp', 'stomping', 'stamp', 'stamp your feet', 'stomp your feet', 'دبدب', 'دبدبة', 'اضرب الارض', 'اضرب الارض بقدميك', 'tape du pied', 'tape des pieds', 'trepigne'] },
  sit: { emoji: ['🪑', '🛋'], name: { ar: 'جلوس', en: 'Sit down', fr: 'S\'asseoir' }, say: { ar: 'سأجلس هنا معك.', en: 'I\'ll sit here with you.', fr: 'Je m\'assois avec toi.' },
    words: ['sit', 'sit down', 'have a seat', 'اجلس', 'جلوس', 'اقعد', 'assieds toi', 'assis', 'assois toi'] },
  bouquet: { emoji: ['💐', '🌹', '🌷', '🌸', '🌺', '🌻'], name: { ar: 'باقة زهور', en: 'Give flowers', fr: 'Offrir des fleurs' }, say: { ar: 'هذه الزهور لك.', en: 'These flowers are for you.', fr: 'Ces fleurs sont pour toi.' },
    words: ['flowers', 'flower', 'bouquet', 'rose', 'roses', 'give flowers', 'زهور', 'زهرة', 'ورد', 'وردة', 'ورود', 'باقة', 'باقة زهور', 'باقة ورد', 'fleurs', 'fleur', 'bouquet de fleurs', 'offre moi des fleurs'] },
  gift: { emoji: ['🎁'], name: { ar: 'هدية', en: 'Give a gift', fr: 'Offrir un cadeau' }, say: { ar: 'أحضرت لك هدية!', en: 'I brought you a present!', fr: 'Je t\'ai apporté un cadeau !' },
    words: ['gift', 'present', 'a gift', 'هدية', 'هديه', 'هدايا', 'cadeau', 'cadeaux', 'offre moi un cadeau'] },
  slip: { emoji: ['🍌', '🤕', '😵'], name: { ar: 'انزلاق مضحك', en: 'Slip and fall', fr: 'Glisser et tomber' }, say: { ar: 'أوبس! أنا بخير.', en: 'Oops! I\'m fine.', fr: 'Oups ! Je vais bien.' },
    words: ['fall', 'fall down', 'slip', 'trip', 'funny fall', 'banana', 'اسقط', 'اوقع', 'قع', 'سقوط', 'انزلق', 'موزة', 'tombe', 'tomber', 'glisse', 'chute', 'banane'] },
  prank: { emoji: ['👻', '🤡', '😈', '🎭'], name: { ar: 'مقلب', en: 'Prank', fr: 'Farce' }, say: { ar: 'بووو! هل خفت؟', en: 'Boo! Did I scare you?', fr: 'Bouh ! Je t\'ai fait peur ?' },
    words: ['prank', 'boo', 'prank me', 'scare me', 'joke', 'مقلب', 'اعمل مقلبا', 'خوفني', 'اخفني', 'بوو', 'farce', 'bouh', 'fais moi peur', 'fais moi une farce'] },
  shy: { emoji: ['🙈', '🫣'], name: { ar: 'خجل', en: 'Shy', fr: 'Timide' }, say: { ar: 'أوه، أخجلتني.', en: 'Oh, you\'re making me blush.', fr: 'Oh, tu me fais rougir.' },
    words: ['shy', 'be shy', 'blush', 'embarrassed', 'خجول', 'خجولا', 'خجل', 'اخجل', 'محرج', 'timide', 'gene', 'rougis'] },
  curious: { emoji: ['👀', '🔍', '🔎'], name: { ar: 'فضول', en: 'Curious', fr: 'Curieux' }, say: { ar: 'ما هذا؟ أخبرني المزيد.', en: 'What is this? Tell me more.', fr: 'C\'est quoi ? Dis-m\'en plus.' },
    words: ['curious', 'be curious', 'curiosity', 'investigate', 'فضول', 'فضولي', 'فضوليا', 'تفحص', 'curieux', 'curiosite', 'examine'] },
  shrug: { emoji: ['🤷', '😕', '🫤', '❓'], name: { ar: 'حيرة', en: 'Confused', fr: 'Perplexe' }, say: { ar: 'لا أدري!', en: 'I have no idea!', fr: 'Aucune idée !' },
    words: ['confused', 'be confused', 'shrug', 'puzzled', 'محتار', 'محتارا', 'حائر', 'حائرا', 'حيرة', 'احتر', 'مرتبك', 'confus', 'perplexe', 'hausse les epaules'] },
  calm: { emoji: ['🧘', '😌', '🕊'], name: { ar: 'هدوء', en: 'Calm', fr: 'Calme' }, say: { ar: 'خذ نفساً عميقاً معي.', en: 'Take a deep breath with me.', fr: 'Respire profondément avec moi.' },
    words: ['calm', 'calm down', 'be calm', 'relax', 'meditate', 'breathe', 'هادئ', 'هادئا', 'اهدا', 'هدوء', 'استرخ', 'تامل', 'تنفس', 'calme', 'calme toi', 'detends toi', 'medite', 'respire'] },
  sing: { emoji: ['🎤', '🎙'], name: { ar: 'غناء', en: 'Sing', fr: 'Chanter' }, say: { ar: 'لا لا لا! هل أعجبك صوتي؟', en: 'La la la! Do you like my voice?', fr: 'La la la ! Tu aimes ma voix ?' },
    words: ['sing', 'singing', 'sing a song', 'song', 'غن', 'غني', 'غناء', 'اغنية', 'غن لي', 'chante', 'chanter', 'chanson', 'chante moi une chanson'] },
  come: { emoji: ['🚶', '🏃'], name: { ar: 'اقترب مني', en: 'Walk to me', fr: 'Venir vers moi' }, say: { ar: 'ها أنا قادم!', en: 'Here I come!', fr: 'J\'arrive !' },
    words: ['come', 'come here', 'come closer', 'walk', 'walk toward me', 'walk towards me', 'walk to me', 'تعال', 'تعال هنا', 'اقترب', 'اقترب مني', 'امش', 'امش نحوي', 'امش الي', 'سر نحوي', 'viens', 'viens ici', 'approche', 'approche toi', 'marche', 'marche vers moi'] },
} as const satisfies Record<string, Entry>;

export type ReactionId = keyof typeof REACTIONS;
export const REACTION_IDS = Object.keys(REACTIONS) as ReactionId[];
/** The heart is an old character that needs a mark to be drawn in colour. */
export const reactionEmoji = (id: ReactionId): string => REACTIONS[id].emoji[0].replace('❤', '❤\ufe0f');

const byEmoji = new Map<string, ReactionId>(REACTION_IDS.flatMap((id) => REACTIONS[id].emoji.map((e) => [e, id] as const)));
const byWords = new Map<string, ReactionId>(REACTION_IDS.flatMap((id) => REACTIONS[id].words.map((w) => [w, id] as const)));

// Said alone, these tell how someone feels and deserve a real answer. "Show me sad" is a request.
const FEELINGS = new Set(['sad', 'unhappy', 'tears', 'sadness', 'angry', 'mad', 'furious', 'anger', 'scared', 'surprised', 'shocked', 'shock', 'bored', 'sleepy', 'excited', 'amazed', 'in love', 'love', 'like', 'cute', 'cool',
  'حزين', 'الحزين', 'حزن', 'زعلان', 'دموع', 'غاضب', 'غضب', 'غضبان', 'معصب', 'مصدوم', 'صدمة', 'خائف', 'مندهش', 'ملل', 'نائم', 'متحمس', 'منبهر', 'بريء', 'حب', 'لطيف', 'باكي',
  'triste', 'tristesse', 'larmes', 'colere', 'en colere', 'fache', 'furieux', 'choque', 'surpris', 'effraye', 'peur', 'blase', 'excite', 'emerveille', 'amoureux', 'amour', 'mignon', 'jealous', 'shy', 'embarrassed', 'curious', 'confused', 'puzzled', 'calm', 'joke', 'غيور', 'غيرة', 'خجول', 'خجل', 'محرج', 'فضول', 'فضولي', 'محتار', 'حائر', 'حيرة', 'مرتبك', 'هادئ', 'jaloux', 'timide', 'gene', 'curieux', 'confus', 'perplexe', 'calme', 'song', 'chanson', 'اغنية', 'laser', 'ليزر', 'rock', 'حجر', 'banana', 'banane', 'موزة', 'trip', 'gift', 'present', 'هدية', 'cadeau', 'walk', 'marche']);

/** The first emoji in the text that the character knows. Skin tones and variants do not matter. */
export function reactionInEmoji(text: string): ReactionId | null {
  for (const char of text) {
    const id = byEmoji.get(char);
    if (id) return id;
  }
  return null;
}

/** Lower case, no accents or vowel marks, one form of each Arabic letter, single spaces. */
export const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
  .replace(/œ/g, 'oe').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
  .replace(/[^\u0621-\u064aa-z0-9]+/g, ' ').trim();

// Polite openings, verbs that ask for a performance, and endings. What is left has to be a known word, nothing else:
// "dance" is a request, "write about dance" is not.
const OPENING = new RegExp(`^(?:${[
  'hey', 'ok', 'now', 'please', 'whsto ai', 'whsto', 'can you', 'could you', 'will you', 'would you', 'i want you to', 'i want', 'i need', 'let s',
  'show me', 'show', 'give me', 'give', 'send me', 'send', 'do', 'make', 'start', 'be', 'become', 'get', 'look', 'act', 'play', 'express', 'a', 'an', 'the', 'your', 'some', 'me',
  'من فضلك', 'لو سمحت', 'رجاء', 'هيا', 'الان', 'هل يمكنك ان', 'هل يمكنك', 'هل تستطيع ان', 'ممكن', 'اريد منك ان', 'اريدك ان', 'اريد', 'ارني', 'اريني', 'ورني', 'وريني', 'اعطني', 'اعطيني', 'ارسل لي', 'ارسل', 'ابعث لي', 'هات', 'اعمل', 'سوي', 'افعل', 'كن', 'صر', 'قم ب', 'وجهك', 'وجها', 'وجه', 'ايموجي', 'رمز',
  's il te plait', 's il vous plait', 'peux tu', 'pouvez vous', 'tu peux', 'je veux', 'montre moi', 'montre', 'donne moi', 'envoie moi', 'envoie', 'fais moi', 'fais', 'sois', 'deviens', 'mets toi', 'un', 'une', 'le', 'la', 'l', 'les', 'des', 'du', 'de', 'ton', 'ta', 'tes', 'visage', 'emoji',
].sort((a, b) => b.length - a.length).join('|')}) `);
const ENDING = new RegExp(` (?:${[
  'please', 'now', 'for me', 'to me', 'with emojis', 'with emoji', 'face', 'emoji', 'emojis', 'reaction', 'expression', 'sign', 'again',
  'من فضلك', 'لو سمحت', 'الان', 'لي', 'من اجلي', 'ايموجي', 'بالايموجي', 'مع الايموجي', 'مرة اخرى',
  's il te plait', 's il vous plait', 'maintenant', 'pour moi', 'avec des emojis', 'encore',
].sort((a, b) => b.length - a.length).join('|')})$`);
const SURPRISE = ['surprise me', 'surprise', 'فاجئني', 'فاجاني', 'فاجيني', 'مفاجاة', 'surprends moi'].map(plain);

/** Reads a short order such as "show me your laughing face". Anything longer or mixed with other words is not one.
    "Surprise me" takes whatever `surprise` picks, which only the server does. */
export function reactionInWords(text: string, surprise?: () => ReactionId): ReactionId | null {
  if (text.length > 80) return null;
  const said = plain(text);
  return asked(said, (left) => {
    if (SURPRISE.includes(left)) return surprise?.() ?? null;
    const id = byWords.get(left);
    return id && !(left === said && FEELINGS.has(left)) ? id : null;
  });
}
/** Takes polite words off an order, one at a time, until `read` knows what is left. */
export function asked<T>(said: string, read: (left: string) => T | null): T | null {
  for (let left = said; ;) {
    const found = read(left);
    if (found) return found;
    const next = left.replace(OPENING, '');
    const shorter = next === left ? left.replace(ENDING, '') : next;
    if (shorter === left) return null;
    left = shorter;
  }
}
export const randomReaction = () => REACTION_IDS[Math.floor(Math.random() * REACTION_IDS.length)]!;

/** Between two orders. The Arabic "and" is written onto the next word, so it is tried last. */
const THEN = [/\s*[,،;؛]\s*(?:and then|then|and|ثم|et puis|puis|et)?\s*|\s+(?:and then|then|and after that|ثم|وبعدها|وبعد ذلك|بعدها|et puis|puis|ensuite)\s+/iu, /\s+(?:and|et)\s+/iu, /\s+و(?=\p{L})/u];
export const MAX_ACTS = 4;
/** Set when the whole message is made of reactions or orders for them, such as "dance then jump". Every part has to be
    known. The server answers those itself, without an AI model. */
export function reactionPlan(message: string, surprise?: () => ReactionId): ReactionId[] {
  if (message.length > 120) return [];
  if (!/[\p{L}\p{N}]/u.test(message)) return [...new Set([...message].flatMap((char) => byEmoji.get(char) ?? []))].slice(0, MAX_ACTS);
  const one = reactionInWords(message, surprise);
  if (one) return [one];
  for (const between of THEN) {
    const parts = message.split(between).filter((p) => p.trim());
    if (parts.length < 2 || parts.length > MAX_ACTS) continue;
    const plans = parts.map((p) => reactionPlan(p, surprise));
    if (plans.every((p) => p.length)) return plans.flat().slice(0, MAX_ACTS);
  }
  return [];
}
export const reactionOnly = (message: string, surprise = randomReaction): ReactionId | null => reactionPlan(message, surprise)[0] ?? null;
/** In the language of the order, or the reader's own when there were no words. */
export function reactionReply(ids: ReactionId | readonly ReactionId[], message: string, locale: Locale): string {
  const language = /[\u0621-\u064a]/.test(message) ? 'ar' : /\p{L}/u.test(message) && locale === 'ar' ? 'en' : locale;
  return [ids].flat().map((id: ReactionId) => `${REACTIONS[id].say[language]} ${reactionEmoji(id)}`).join(' ');
}

/** What a message asks of the character at once: emoji it knows, or orders in words. Pasted documents ask nothing. */
export function reactionsIn(message: string): ReactionId[] {
  if (message.length > 400) return [];
  const plan = reactionPlan(message);
  const first = plan.length ? null : reactionInEmoji(message);
  return first ? [first] : plan;
}
export const reactionIn = (message: string): ReactionId | null => reactionsIn(message)[0] ?? null;

/** The AI answers with an emoji from the list to make the character act. Long answers only use emoji as decoration. */
export const reactionInAnswer = (answer: string): ReactionId | null => (answer.length <= 280 ? reactionInEmoji(answer) : null);
