/**
 * Demo content for local development. All businesses and people are fictional;
 * scenic spots are real places with approximate coordinates.
 */
import type { AimagCode } from "../src/lib/aimags";

type L10n = { en: string; mn: string; zh: string };

export type SeedRoom = {
  name: L10n;
  maxGuests: number;
  units: number;
  priceMnt: number;
  beds: { type: string; count: number }[];
};

export type SeedProperty = {
  slug: string;
  owner: "bat" | "oyunaa";
  type: "ger_camp" | "hotel" | "guesthouse" | "hostel" | "lodge" | "homestay";
  lat: number;
  lng: number;
  /** Code from src/lib/aimags.ts. */
  aimag: AimagCode;
  soum?: string;
  city?: string;
  stars?: number;
  season?: [number, number];
  featured: boolean;
  policy: "flexible" | "moderate" | "strict";
  name: L10n;
  short: L10n;
  amenities: string[];
  rooms: SeedRoom[];
};

export const amenitySeed: { code: string; icon: string; labels: L10n }[] = [
  { code: "wifi", icon: "wifi", labels: { en: "Wi-Fi", mn: "Wi-Fi", zh: "无线网络" } },
  { code: "hot_shower", icon: "shower-head", labels: { en: "Hot shower", mn: "Халуун шүршүүр", zh: "热水淋浴" } },
  { code: "breakfast", icon: "coffee", labels: { en: "Breakfast included", mn: "Өглөөний цай багтсан", zh: "含早餐" } },
  { code: "restaurant", icon: "utensils", labels: { en: "Restaurant", mn: "Ресторан", zh: "餐厅" } },
  { code: "parking", icon: "car", labels: { en: "Free parking", mn: "Үнэгүй зогсоол", zh: "免费停车" } },
  { code: "stove_heating", icon: "flame", labels: { en: "Wood-stove heating", mn: "Зуухан халаалт", zh: "火炉取暖" } },
  { code: "lake_view", icon: "waves", labels: { en: "Lake view", mn: "Нуурын үзэмж", zh: "湖景" } },
  { code: "horse_riding", icon: "footprints", labels: { en: "Horse riding", mn: "Морь унах", zh: "骑马" } },
  { code: "camel_riding", icon: "sun", labels: { en: "Camel riding", mn: "Тэмээ унах", zh: "骑骆驼" } },
  { code: "guided_tours", icon: "map", labels: { en: "Guided tours", mn: "Хөтөчтэй аялал", zh: "导游服务" } },
  { code: "sauna", icon: "thermometer", labels: { en: "Sauna", mn: "Саун", zh: "桑拿" } },
  { code: "solar_power", icon: "sun-medium", labels: { en: "Solar power", mn: "Нарны эрчим хүч", zh: "太阳能供电" } },
  { code: "airport_transfer", icon: "plane", labels: { en: "Airport transfer", mn: "Онгоцны буудлын тээвэр", zh: "机场接送" } },
  { code: "laundry", icon: "shirt", labels: { en: "Laundry", mn: "Угаалга", zh: "洗衣服务" } },
  { code: "family_rooms", icon: "users", labels: { en: "Family rooms", mn: "Гэр бүлийн өрөө", zh: "家庭房" } },
];

export const propertySeed: SeedProperty[] = [
  {
    slug: "blue-pearl-lakeside-camp",
    owner: "bat",
    type: "ger_camp",
    lat: 50.5503,
    lng: 100.2012,
    aimag: "khuvsgul",
    soum: "Alag-Erdene",
    season: [6, 9],
    featured: true,
    policy: "moderate",
    name: { en: "Blue Pearl Lakeside Camp", mn: "Хөх сувд нуурын эргийн бааз", zh: "蓝色明珠湖畔营地" },
    short: {
      en: "Felt gers a few steps from the clear water of Lake Khövsgöl, with larch forest behind.",
      mn: "Хөвсгөл нуурын тунгалаг уснаас хэдхэн алхмын зайд, шинэс модтой ойн дэргэдэх эсгий гэрүүд.",
      zh: "毡房距库苏古尔湖清澈的湖水仅几步之遥，身后是落叶松林。",
    },
    amenities: ["hot_shower", "breakfast", "restaurant", "stove_heating", "lake_view", "horse_riding", "sauna", "parking"],
    rooms: [
      { name: { en: "Lakeview ger", mn: "Нуурын үзэмжтэй гэр", zh: "湖景蒙古包" }, maxGuests: 4, units: 8, priceMnt: 180000, beds: [{ type: "single", count: 4 }] },
      { name: { en: "Family ger", mn: "Гэр бүлийн гэр", zh: "家庭蒙古包" }, maxGuests: 6, units: 4, priceMnt: 240000, beds: [{ type: "double", count: 1 }, { type: "single", count: 4 }] },
    ],
  },
  {
    slug: "turtle-rock-eco-ger-lodge",
    owner: "bat",
    type: "ger_camp",
    lat: 47.915,
    lng: 107.432,
    aimag: "tuv",
    soum: "Nalaikh",
    featured: true,
    policy: "flexible",
    name: { en: "Turtle Rock Eco Ger Lodge", mn: "Мэлхий хад эко гэр бааз", zh: "乌龟石生态蒙古包营地" },
    short: {
      en: "Solar-powered gers among the granite valleys of Gorkhi-Terelj, 70 km from Ulaanbaatar.",
      mn: "Улаанбаатараас 70 км зайтай, Горхи-Тэрэлжийн боржин хөндий дэх нарны эрчим хүчтэй гэрүүд.",
      zh: "位于特勒吉花岗岩山谷中的太阳能蒙古包，距乌兰巴托 70 公里。",
    },
    amenities: ["wifi", "hot_shower", "breakfast", "restaurant", "stove_heating", "horse_riding", "guided_tours", "solar_power", "parking"],
    rooms: [
      { name: { en: "Standard ger", mn: "Энгийн гэр", zh: "标准蒙古包" }, maxGuests: 3, units: 10, priceMnt: 150000, beds: [{ type: "single", count: 3 }] },
      { name: { en: "Deluxe ger with bathroom", mn: "Ариун цэврийн өрөөтэй люкс гэр", zh: "带独立卫浴的豪华蒙古包" }, maxGuests: 2, units: 4, priceMnt: 260000, beds: [{ type: "double", count: 1 }] },
    ],
  },
  {
    slug: "tuul-river-boutique-hotel",
    owner: "oyunaa",
    type: "hotel",
    lat: 47.9135,
    lng: 106.915,
    aimag: "ulaanbaatar",
    city: "Ulaanbaatar",
    stars: 4,
    featured: true,
    policy: "moderate",
    name: { en: "Tuul River Boutique Hotel", mn: "Туул гол бутик зочид буудал", zh: "图拉河精品酒店" },
    short: {
      en: "A calm base in central Ulaanbaatar, with rooftop views over the city and the Bogd Khan mountains.",
      mn: "Улаанбаатарын төвд байрлах тайван буудал. Дээвэр дээрээс хот болон Богд хан уулыг харах боломжтой.",
      zh: "位于乌兰巴托市中心的宁静之所，屋顶可眺望城市和博格达汗山。",
    },
    amenities: ["wifi", "hot_shower", "breakfast", "restaurant", "airport_transfer", "laundry", "family_rooms", "parking"],
    rooms: [
      { name: { en: "Deluxe double", mn: "Люкс хоёр хүний өрөө", zh: "豪华大床房" }, maxGuests: 2, units: 20, priceMnt: 320000, beds: [{ type: "queen", count: 1 }] },
      { name: { en: "Family suite", mn: "Гэр бүлийн өрөө", zh: "家庭套房" }, maxGuests: 4, units: 6, priceMnt: 520000, beds: [{ type: "king", count: 1 }, { type: "sofa", count: 1 }] },
    ],
  },
  {
    slug: "singing-dunes-desert-camp",
    owner: "oyunaa",
    type: "ger_camp",
    lat: 43.802,
    lng: 102.254,
    aimag: "umnugovi",
    soum: "Sevrei",
    season: [5, 10],
    featured: true,
    policy: "strict",
    name: { en: "Singing Dunes Desert Camp", mn: "Дуут манхан говийн бааз", zh: "鸣沙戈壁营地" },
    short: {
      en: "Wake up facing Khongoryn Els, the Gobi's tallest dunes. Camel treks leave from the camp.",
      mn: "Говийн хамгийн өндөр элсэн манхан болох Хонгорын элсийг харж сэрээрэй. Тэмээн аялал баазаас эхэлнэ.",
      zh: "醒来即可看到戈壁最高的洪戈尔沙丘，骑骆驼行程从营地出发。",
    },
    amenities: ["hot_shower", "breakfast", "restaurant", "camel_riding", "guided_tours", "solar_power", "parking"],
    rooms: [
      { name: { en: "Desert ger", mn: "Говийн гэр", zh: "沙漠蒙古包" }, maxGuests: 3, units: 12, priceMnt: 170000, beds: [{ type: "single", count: 3 }] },
      { name: { en: "Premium ger", mn: "Тансаг гэр", zh: "高级蒙古包" }, maxGuests: 2, units: 4, priceMnt: 280000, beds: [{ type: "double", count: 1 }] },
    ],
  },
  {
    slug: "orkhon-waterfall-riverside-camp",
    owner: "bat",
    type: "ger_camp",
    lat: 46.795,
    lng: 101.97,
    aimag: "uvurkhangai",
    soum: "Bat-Ölzii",
    season: [6, 9],
    featured: true,
    policy: "moderate",
    name: { en: "Orkhon Waterfall Riverside Camp", mn: "Орхоны хүрхрээ голын эргийн бааз", zh: "鄂尔浑瀑布河畔营地" },
    short: {
      en: "Riverside gers in the UNESCO-listed Orkhon Valley, a short walk from the 20-metre waterfall.",
      mn: "ЮНЕСКО-гийн өвд бүртгэгдсэн Орхоны хөндийд, 20 метрийн өндөр хүрхрээнээс алхах зайд байрлах голын эргийн гэрүүд.",
      zh: "位于联合国教科文组织世界遗产鄂尔浑河谷的河畔蒙古包，步行即可到达 20 米高的瀑布。",
    },
    amenities: ["hot_shower", "breakfast", "stove_heating", "horse_riding", "guided_tours", "parking"],
    rooms: [
      { name: { en: "Riverside ger", mn: "Голын эргийн гэр", zh: "河畔蒙古包" }, maxGuests: 4, units: 8, priceMnt: 140000, beds: [{ type: "single", count: 4 }] },
    ],
  },
  {
    slug: "karakorum-heritage-guesthouse",
    owner: "oyunaa",
    type: "guesthouse",
    lat: 47.1975,
    lng: 102.824,
    aimag: "uvurkhangai",
    soum: "Kharkhorin",
    city: "Kharkhorin",
    featured: true,
    policy: "flexible",
    name: { en: "Karakorum Heritage Guesthouse", mn: "Хархорум өв соёлын зочны байр", zh: "哈拉和林遗产客栈" },
    short: {
      en: "A family-run guesthouse a short walk from Erdene Zuu Monastery and the old imperial capital.",
      mn: "Эрдэнэ Зуу хийд болон эртний эзэнт гүрний нийслэлээс алхах зайд, гэр бүлээрээ ажиллуулдаг зочны байр.",
      zh: "家庭经营的客栈，步行即可到达额尔德尼召寺和古代帝国都城遗址。",
    },
    amenities: ["wifi", "hot_shower", "breakfast", "laundry", "family_rooms", "parking"],
    rooms: [
      { name: { en: "Twin room", mn: "Хоёр ортой өрөө", zh: "双床房" }, maxGuests: 2, units: 6, priceMnt: 90000, beds: [{ type: "single", count: 2 }] },
      { name: { en: "Courtyard ger", mn: "Хашаан дахь гэр", zh: "庭院蒙古包" }, maxGuests: 3, units: 3, priceMnt: 80000, beds: [{ type: "single", count: 3 }] },
    ],
  },
  {
    slug: "white-lake-volcano-lodge",
    owner: "bat",
    type: "lodge",
    lat: 48.1832,
    lng: 99.765,
    aimag: "arkhangai",
    soum: "Tariat",
    season: [6, 9],
    featured: true,
    policy: "moderate",
    name: { en: "White Lake Volcano Lodge", mn: "Цагаан нуур галт уулын амралтын газар", zh: "白湖火山度假小屋" },
    short: {
      en: "Log cabins on the shore of Terkhiin Tsagaan Lake, below the extinct Khorgo volcano.",
      mn: "Унтарсан Хорго галт уулын бэлд, Тэрхийн Цагаан нуурын эрэг дээрх модон байшингууд.",
      zh: "位于霍尔格死火山脚下、特尔欣查干湖畔的木屋。",
    },
    amenities: ["hot_shower", "breakfast", "restaurant", "stove_heating", "lake_view", "horse_riding", "sauna"],
    rooms: [
      { name: { en: "Lake cabin", mn: "Нуурын эргийн байшин", zh: "湖畔木屋" }, maxGuests: 4, units: 6, priceMnt: 200000, beds: [{ type: "double", count: 1 }, { type: "single", count: 2 }] },
    ],
  },
  {
    slug: "hustai-wild-horse-homestay",
    owner: "oyunaa",
    type: "homestay",
    lat: 47.65,
    lng: 105.88,
    aimag: "tuv",
    soum: "Altanbulag",
    featured: false,
    policy: "flexible",
    name: { en: "Hustai Wild Horse Homestay", mn: "Хустайн тахь айлын байр", zh: "呼斯台野马民宿" },
    short: {
      en: "Stay with a herder family near Hustai National Park, home of the wild takhi horses.",
      mn: "Тахь адуу нутагладаг Хустайн байгалийн цогцолборт газрын ойролцоо малчин айлд хоноорой.",
      zh: "入住呼斯台国家公园附近的牧民家庭，这里是野生普氏野马的家园。",
    },
    amenities: ["breakfast", "stove_heating", "horse_riding", "family_rooms"],
    rooms: [
      { name: { en: "Family ger", mn: "Айлын гэр", zh: "家庭蒙古包" }, maxGuests: 5, units: 2, priceMnt: 110000, beds: [{ type: "single", count: 5 }] },
    ],
  },
];

export type SeedSpot = {
  key: string;
  lat: number;
  lng: number;
  category:
    | "lake"
    | "mountain"
    | "waterfall"
    | "desert"
    | "steppe"
    | "forest"
    | "hot_spring"
    | "historic"
    | "viewpoint"
    | "national_park";
  bestSeason: string;
  featured: boolean;
  name: L10n;
  description: L10n;
};

export const spotSeed: SeedSpot[] = [
  {
    key: "khuvsgul-lake",
    lat: 51.1,
    lng: 100.45,
    category: "lake",
    bestSeason: "Jun–Sep",
    featured: true,
    name: { en: "Lake Khövsgöl", mn: "Хөвсгөл нуур", zh: "库苏古尔湖" },
    description: {
      en: "Mongolia's deepest lake, holding about 70% of the country's fresh water, ringed by taiga and mountains.",
      mn: "Монголын хамгийн гүн нуур. Улсын цэвэр усны нөөцийн 70 орчим хувийг агуулдаг бөгөөд тайга, уулсаар хүрээлэгдсэн.",
      zh: "蒙古最深的湖泊，蕴藏全国约 70% 的淡水，四周环绕着针叶林和群山。",
    },
  },
  {
    key: "orkhon-waterfall",
    lat: 46.7867,
    lng: 101.9582,
    category: "waterfall",
    bestSeason: "Jul–Aug",
    featured: true,
    name: { en: "Orkhon Waterfall", mn: "Орхоны хүрхрээ (Улаан цутгалан)", zh: "鄂尔浑瀑布" },
    description: {
      en: "A 20-metre waterfall dropping into a basalt gorge, at its fullest after the summer rains.",
      mn: "Базальт хавцал руу унадаг 20 метрийн өндөртэй хүрхрээ. Зуны борооны дараа хамгийн их устай.",
      zh: "一条落入玄武岩峡谷的 20 米高瀑布，夏季雨后水量最为丰沛。",
    },
  },
  {
    key: "khongoryn-els",
    lat: 43.78,
    lng: 102.2,
    category: "desert",
    bestSeason: "May–Oct",
    featured: true,
    name: { en: "Khongoryn Els", mn: "Хонгорын элс", zh: "洪戈尔沙丘" },
    description: {
      en: "The 'singing dunes': a 100 km band of sand up to 300 m high that hums when the wind blows.",
      mn: "\"Дуут манхан\": 100 км урт, 300 м хүртэл өндөр элсэн манхан. Салхи салхилахад дуугардаг.",
      zh: "“鸣沙山”：绵延 100 公里、高达 300 米的沙带，起风时会发出嗡鸣声。",
    },
  },
  {
    key: "yolyn-am",
    lat: 43.4917,
    lng: 104.0667,
    category: "mountain",
    bestSeason: "Jun–Aug",
    featured: true,
    name: { en: "Yolyn Am (Vulture Valley)", mn: "Ёлын ам", zh: "鹰谷" },
    description: {
      en: "A narrow gorge in the Gobi Gurvan Saikhan mountains where ice can linger into summer.",
      mn: "Говь гурван сайхан нурууны нарийн хавцал. Энд мөс зуны улиралд ч хайлахгүй үлдэх нь бий.",
      zh: "戈壁古尔班赛罕山中的一道狭窄峡谷，冰层有时可留存至夏季。",
    },
  },
  {
    key: "terkhiin-tsagaan",
    lat: 48.1667,
    lng: 99.7333,
    category: "lake",
    bestSeason: "Jun–Sep",
    featured: true,
    name: { en: "Terkhiin Tsagaan Lake", mn: "Тэрхийн Цагаан нуур", zh: "特尔欣查干湖（白湖）" },
    description: {
      en: "A freshwater lake formed by ancient lava flows, popular for swimming, fishing and birdwatching.",
      mn: "Эртний галт уулын лаавын урсгалаар үүссэн цэнгэг устай нуур. Усанд сэлэх, загасчлах, шувуу ажиглахад тохиромжтой.",
      zh: "由远古熔岩流形成的淡水湖，适合游泳、钓鱼和观鸟。",
    },
  },
  {
    key: "khorgo-volcano",
    lat: 48.1658,
    lng: 99.8569,
    category: "mountain",
    bestSeason: "Jun–Sep",
    featured: false,
    name: { en: "Khorgo Volcano", mn: "Хорго уул", zh: "霍尔格火山" },
    description: {
      en: "An extinct volcano with a crater you can walk around, overlooking lava fields and the White Lake.",
      mn: "Тойрон алхаж болох тогоотой унтарсан галт уул. Лаавын талбай болон Цагаан нуурыг харж болно.",
      zh: "一座死火山，可沿火山口步行一周，俯瞰熔岩原和白湖。",
    },
  },
  {
    key: "turtle-rock",
    lat: 47.9075,
    lng: 107.421,
    category: "viewpoint",
    bestSeason: "Year-round",
    featured: true,
    name: { en: "Turtle Rock", mn: "Мэлхий хад", zh: "乌龟石" },
    description: {
      en: "A granite formation shaped like a turtle, the symbol of Gorkhi-Terelj National Park.",
      mn: "Яст мэлхий хэлбэртэй боржин хад, Горхи-Тэрэлжийн байгалийн цогцолборт газрын бэлгэ тэмдэг.",
      zh: "形似乌龟的花岗岩奇石，是特勒吉国家公园的标志。",
    },
  },
  {
    key: "bayanzag",
    lat: 44.1381,
    lng: 103.7286,
    category: "desert",
    bestSeason: "May–Sep",
    featured: false,
    name: { en: "Flaming Cliffs (Bayanzag)", mn: "Баянзаг", zh: "火焰崖（巴音扎格）" },
    description: {
      en: "Red sandstone cliffs that glow at sunset, famous for the first dinosaur eggs ever found.",
      mn: "Нар жаргахад улаан туяа цацруулдаг элсэн чулуун хад. Дэлхийд анх удаа үлэг гүрвэлийн өндөг олдсон газар.",
      zh: "日落时泛着红光的砂岩悬崖，因发现世界上第一批恐龙蛋而闻名。",
    },
  },
  {
    key: "erdene-zuu",
    lat: 47.2019,
    lng: 102.8417,
    category: "historic",
    bestSeason: "Year-round",
    featured: true,
    name: { en: "Erdene Zuu Monastery", mn: "Эрдэнэ Зуу хийд", zh: "额尔德尼召" },
    description: {
      en: "Mongolia's oldest surviving Buddhist monastery (1585), built from the ruins of Karakorum.",
      mn: "Хархорумын туурин дээр баригдсан, Монголын хамгийн эртний (1585 он) хадгалагдан үлдсэн буддын хийд.",
      zh: "蒙古现存最古老的佛教寺院（1585 年），以哈拉和林遗址的材料建成。",
    },
  },
  {
    key: "chinggis-statue",
    lat: 47.8081,
    lng: 107.5294,
    category: "historic",
    bestSeason: "Year-round",
    featured: false,
    name: { en: "Chinggis Khaan Equestrian Statue", mn: "Чингис хааны морьт хөшөө", zh: "成吉思汗骑马雕像" },
    description: {
      en: "A 40-metre stainless-steel statue on the steppe east of Ulaanbaatar, with a viewing deck in the horse's head.",
      mn: "Улаанбаатараас зүүн тийш тал хээрт сүндэрлэх 40 метрийн зэвэрдэггүй гангаар хийсэн хөшөө. Морины толгойд нь үзэх тавцантай.",
      zh: "矗立在乌兰巴托以东草原上的 40 米高不锈钢雕像，马头处设有观景台。",
    },
  },
  {
    key: "hustai-np",
    lat: 47.6667,
    lng: 105.8833,
    category: "national_park",
    bestSeason: "Jun–Sep",
    featured: false,
    name: { en: "Hustai National Park", mn: "Хустайн нуруу", zh: "呼斯台国家公园" },
    description: {
      en: "Rolling steppe where the takhi (Przewalski's horse) was successfully reintroduced to the wild.",
      mn: "Тахь адууг байгальд нь амжилттай сэргээн нутагшуулсан долгионт тал хээр.",
      zh: "起伏的草原，普氏野马（塔黑）在这里成功重返野外。",
    },
  },
];

export const reviewSnippets: { rating: number; locale: "en" | "mn" | "zh"; body: string }[] = [
  { rating: 5, locale: "en", body: "The stars at night were unreal, and the hosts kept the stove going until morning." },
  { rating: 5, locale: "mn", body: "Маш цэвэрхэн, хоол нь амттай. Дахин ирнэ ээ!" },
  { rating: 4, locale: "zh", body: "风景太美了，蒙古包很温暖，就是晚上有点冷，记得带厚衣服。" },
  { rating: 5, locale: "en", body: "Best stay of our trip. The horse ride at sunset is a must." },
  { rating: 4, locale: "en", body: "Lovely spot and friendly staff. The road in is rough, so plan extra time." },
  { rating: 5, locale: "zh", body: "主人非常热情，早餐丰盛，强烈推荐！" },
  { rating: 4, locale: "mn", body: "Байршил нь гоё, үйлчилгээ сайн. Шүршүүрийн ус заримдаа хүйтэн байсан." },
];

/** Host replies on seeded reviews, in the host's language. */
export const hostReplies = {
  en: "Thank you for staying with us! We hope to welcome you back, maybe for the winter festival next time.",
  mn: "Манайд зочилсонд баярлалаа! Дараагийн удаа өвлийн наадмаар ирээрэй.",
} as const;
