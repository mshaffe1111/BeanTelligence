/**
 * Canonical Specialty Coffee Geography, Varietal, Weight, Elevation & Tasting-Note Choice Catalogs.
 *
 * Powers structured dropdowns, quick-pick chips, region -> country inference,
 * and combined "Origin, Region" splitting in Coffee Entry (`#/entry`) and AI Paste-Back.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type { CoffeeBag, ElevationClass, CoffeeSpecies } from './contracts';
import { FLAVOR_WHEEL_FAMILIES } from './cupping/scoring';
import { normalizeCoffeeSearchText } from './storage/schema';

// ---------------------------------------------------------------------------
// 1. Specialty Coffee Origin & Region Catalog (38 Origins, 265+ Regions)
// ---------------------------------------------------------------------------

export type CoffeeMacroRegion =
  | 'East & Central Africa'
  | 'South America'
  | 'Central America & Mexico'
  | 'Asia & Pacific'
  | 'Middle East'
  | 'Caribbean & North America'
  | 'Blend';

export interface CoffeeOriginCatalogEntry {
  id: string;
  country: string;
  aliases: readonly string[];
  macroRegion: CoffeeMacroRegion;
  typicalElevationM: readonly [number, number];
  regions: readonly string[];
}

export const COFFEE_ORIGIN_CATALOG: readonly CoffeeOriginCatalogEntry[] = [
  {
    id: 'ethiopia',
    country: 'Ethiopia',
    aliases: ['ethiopian'],
    macroRegion: 'East & Central Africa',
    typicalElevationM: [1750, 2300],
    regions: [
      'Yirgacheffe',
      'Guji',
      'Sidama',
      'Gedeb',
      'Worka',
      'Hambela',
      'Uraga',
      'Shakiso',
      'West Arsi',
      'Bench Maji / Gesha Village',
      'Kaffa',
      'Limu',
      'Jimma',
      'Harrar',
      'Illubabor',
      'Nekemte / Wollega',
    ],
  },
  {
    id: 'colombia',
    country: 'Colombia',
    aliases: ['colombian', 'columbia'],
    macroRegion: 'South America',
    typicalElevationM: [1500, 2150],
    regions: [
      'Huila',
      'Nariño',
      'Cauca',
      'Tolima',
      'Quindío',
      'Antioquia',
      'Risaralda',
      'Caldas',
      'Santander',
      'Sierra Nevada de Santa Marta',
      'Cundinamarca',
      'Pitalito',
      'Acevedo',
      'Planadas',
      'Inzá',
      'Caquetá',
      'Valle del Cauca',
      'Boyacá',
    ],
  },
  {
    id: 'kenya',
    country: 'Kenya',
    aliases: ['kenyan'],
    macroRegion: 'East & Central Africa',
    typicalElevationM: [1600, 2100],
    regions: [
      'Nyeri',
      'Kirinyaga',
      'Kiambu',
      "Murang'a",
      'Embu',
      'Meru',
      'Thika',
      'Machakos',
      'Nakuru',
      'Kericho',
      'Nandi',
      'Bungoma',
      'Kisii',
    ],
  },
  {
    id: 'panama',
    country: 'Panama',
    aliases: ['panamanian'],
    macroRegion: 'Central America & Mexico',
    typicalElevationM: [1450, 2000],
    regions: [
      'Boquete',
      'Volcán',
      'Renacimiento',
      'Candela',
      'Santa Clara',
      'Chiriquí',
    ],
  },
  {
    id: 'costa_rica',
    country: 'Costa Rica',
    aliases: ['costa rican'],
    macroRegion: 'Central America & Mexico',
    typicalElevationM: [1300, 1950],
    regions: [
      'Tarrazú',
      'West Valley',
      'Central Valley',
      'Brunca',
      'Tres Ríos',
      'Orosi',
      'Turrialba',
      'Dota',
      'Chirripó',
      'Guanacaste',
    ],
  },
  {
    id: 'guatemala',
    country: 'Guatemala',
    aliases: ['guatemalan'],
    macroRegion: 'Central America & Mexico',
    typicalElevationM: [1350, 2000],
    regions: [
      'Antigua',
      'Huehuetenango',
      'Acatenango',
      'Cobán',
      'Atitlán',
      'Fraijanes',
      'San Marcos',
      'Nuevo Oriente',
    ],
  },
  {
    id: 'el_salvador',
    country: 'El Salvador',
    aliases: ['salvadoran'],
    macroRegion: 'Central America & Mexico',
    typicalElevationM: [1250, 1850],
    regions: [
      'Santa Ana / Ilamatepec',
      'Apaneca-Ilamatepec',
      'Chalatenango',
      'Alotepec-Metapán',
      'El Bálsamo-Quezaltepec',
      'Chichontepec',
      'Tecapa-Chinameca',
      'Cacahuatique',
    ],
  },
  {
    id: 'honduras',
    country: 'Honduras',
    aliases: ['honduran'],
    macroRegion: 'Central America & Mexico',
    typicalElevationM: [1300, 1850],
    regions: [
      'Santa Bárbara',
      'Copán',
      'Marcala / La Paz',
      'Montecillos',
      'Opalaca',
      'Comayagua',
      'El Paraíso',
      'Agalta',
      'Ocotepeque',
    ],
  },
  {
    id: 'nicaragua',
    country: 'Nicaragua',
    aliases: ['nicaraguan'],
    macroRegion: 'Central America & Mexico',
    typicalElevationM: [1150, 1700],
    regions: [
      'Jinotega',
      'Matagalpa',
      'Nueva Segovia',
      'Madriz',
      'Estelí',
      'Dipilto',
      'Boaco',
    ],
  },
  {
    id: 'brazil',
    country: 'Brazil',
    aliases: ['brazilian', 'brasil'],
    macroRegion: 'South America',
    typicalElevationM: [900, 1400],
    regions: [
      'Sul de Minas',
      'Cerrado Mineiro',
      'Mantiqueira de Minas',
      'Mogiana',
      'Chapada Diamantina',
      'Matas de Minas',
      'Espírito Santo',
      'Bahia',
      'Paraná',
    ],
  },
  {
    id: 'peru',
    country: 'Peru',
    aliases: ['peruvian'],
    macroRegion: 'South America',
    typicalElevationM: [1450, 2100],
    regions: [
      'Cajamarca',
      'Jaén',
      'San Ignacio',
      'Cusco',
      'Villa Rica / Pasco',
      'Chanchamayo / Junín',
      'Amazonas',
      'San Martín',
      'Puno',
      'Piura',
    ],
  },
  {
    id: 'ecuador',
    country: 'Ecuador',
    aliases: ['ecuadorian'],
    macroRegion: 'South America',
    typicalElevationM: [1450, 2150],
    regions: [
      'Loja',
      'Pichincha',
      'Zamora-Chinchipe',
      'Imbabura',
      'Azuay',
      'El Oro',
      'Chimborazo',
      'Carchi',
      'Galápagos',
    ],
  },
  {
    id: 'bolivia',
    country: 'Bolivia',
    aliases: ['bolivian'],
    macroRegion: 'South America',
    typicalElevationM: [1500, 2100],
    regions: [
      'Caranavi',
      'Yungas',
      'La Paz',
      'Samaipata / Santa Cruz',
      'Takesi',
    ],
  },
  {
    id: 'mexico',
    country: 'Mexico',
    aliases: ['mexican'],
    macroRegion: 'Central America & Mexico',
    typicalElevationM: [1150, 1750],
    regions: [
      'Chiapas',
      'Oaxaca',
      'Veracruz',
      'Puebla',
      'Guerrero',
      'Nayarit',
      'Hidalgo',
      'Jalisco',
    ],
  },
  {
    id: 'rwanda',
    country: 'Rwanda',
    aliases: ['rwandan'],
    macroRegion: 'East & Central Africa',
    typicalElevationM: [1650, 2100],
    regions: [
      'Nyamasheke',
      'Huye',
      'Nyamagabe',
      'Gakenke',
      'Rutsiro',
      'Karongi',
      'Rubavu',
      'Rulindo',
      'Gicumbi',
    ],
  },
  {
    id: 'burundi',
    country: 'Burundi',
    aliases: ['burundian'],
    macroRegion: 'East & Central Africa',
    typicalElevationM: [1650, 2050],
    regions: [
      'Kayanza',
      'Ngozi',
      'Muyinga',
      'Karuzi',
      'Bubanza',
      'Kirundo',
      'Muramvya',
      'Gitega',
    ],
  },
  {
    id: 'tanzania',
    country: 'Tanzania',
    aliases: ['tanzanian'],
    macroRegion: 'East & Central Africa',
    typicalElevationM: [1450, 1950],
    regions: [
      'Kilimanjaro',
      'Arusha',
      'Mbeya',
      'Songwe',
      'Ruvuma / Mbinga',
      'Ngorongoro',
      'Kigoma',
      'Tarime',
    ],
  },
  {
    id: 'uganda',
    country: 'Uganda',
    aliases: ['ugandan'],
    macroRegion: 'East & Central Africa',
    typicalElevationM: [1400, 2100],
    regions: [
      'Mount Elgon / Sipi Falls',
      'Rwenzori',
      'West Nile',
      'Kabale / Kisoro',
      'Bugisu',
      'Central / Mukono',
    ],
  },
  {
    id: 'dr_congo',
    country: 'DR Congo',
    aliases: ['congo', 'drc', 'democratic republic of the congo'],
    macroRegion: 'East & Central Africa',
    typicalElevationM: [1500, 2050],
    regions: [
      'South Kivu',
      'North Kivu',
      'Lake Kivu / Idjwi',
      'Ituri',
      'Virunga',
    ],
  },
  {
    id: 'malawi',
    country: 'Malawi',
    aliases: ['malawian'],
    macroRegion: 'East & Central Africa',
    typicalElevationM: [1200, 1850],
    regions: [
      'Misuku Hills',
      'Phoka Hills',
      'Vipya North',
      'Shire Highlands / Thyolo',
      'Zomba',
    ],
  },
  {
    id: 'zambia',
    country: 'Zambia',
    aliases: ['zambian'],
    macroRegion: 'East & Central Africa',
    typicalElevationM: [1250, 1650],
    regions: [
      'Northern Province / Kasama',
      'Muchinga / Isoka',
      'Lusaka',
    ],
  },
  {
    id: 'yemen',
    country: 'Yemen',
    aliases: ['yemeni'],
    macroRegion: 'Middle East',
    typicalElevationM: [1700, 2400],
    regions: [
      'Haraz',
      'Bani Mattar',
      'Haimah',
      'Bani Ismail',
      'Al Haymah',
      "Yafe'a",
      'Ibb',
      'Dhamar',
    ],
  },
  {
    id: 'indonesia',
    country: 'Indonesia',
    aliases: ['indonesian', 'sumatra', 'sulawesi'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [1150, 1750],
    regions: [
      'Sumatra Aceh / Gayo',
      'Sumatra Mandheling',
      'Sumatra Lintong',
      'West Java / Preanger',
      'East Java / Ijen',
      'Bali Kintamani',
      'Sulawesi Toraja',
      'Flores Bajawa',
      'Flores Manggarai',
    ],
  },
  {
    id: 'vietnam',
    country: 'Vietnam',
    aliases: ['vietnamese', 'viet nam'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [800, 1650],
    regions: [
      'Lâm Đồng / Đà Lạt',
      'Cầu Đất',
      'Đắk Lắk / Buôn Ma Thuột',
      'Quảng Trị / Khe Sanh',
      'Sơn La',
      'Gia Lai',
      'Kon Tum',
    ],
  },
  {
    id: 'papua_new_guinea',
    country: 'Papua New Guinea',
    aliases: ['png'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [1400, 1950],
    regions: [
      'Eastern Highlands / Goroka',
      'Western Highlands / Wahgi Valley',
      'Simbu / Chimbu',
      'Jiwaka',
      'Morobe',
    ],
  },
  {
    id: 'timor_leste',
    country: 'Timor-Leste',
    aliases: ['east timor', 'timor'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [1300, 1850],
    regions: [
      'Ermera',
      'Ainaro',
      'Liquiçá',
      'Manufahi',
      'Aileu',
    ],
  },
  {
    id: 'india',
    country: 'India',
    aliases: ['indian'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [1000, 1650],
    regions: [
      'Chikmagalur',
      'Coorg / Kodagu',
      'Bababudangiri',
      'Araku Valley',
      'Nilgiris',
      'Shevaroy Hills',
      'Wayanad',
      'Biligiriranga Hills',
    ],
  },
  {
    id: 'china',
    country: 'China',
    aliases: ['chinese', 'yunnan'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [1200, 1800],
    regions: [
      "Yunnan Pu'er",
      'Yunnan Baoshan',
      'Yunnan Dehong',
      'Yunnan Menglian',
      'Yunnan Lincang',
      'Hainan',
    ],
  },
  {
    id: 'myanmar',
    country: 'Myanmar',
    aliases: ['burma', 'burmese'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [1200, 1750],
    regions: [
      'Ywangan',
      'Pyin Oo Lwin',
      'Hopong',
      'Mogok',
      'Chin State',
      'Shan State',
    ],
  },
  {
    id: 'thailand',
    country: 'Thailand',
    aliases: ['thai'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [1100, 1600],
    regions: [
      'Chiang Rai / Doi Chang',
      'Chiang Mai / Doi Saket',
      'Mae Hong Son',
      'Nan',
      'Doi Tung',
      'Chumphon',
    ],
  },
  {
    id: 'taiwan',
    country: 'Taiwan',
    aliases: ['taiwanese'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [800, 1500],
    regions: [
      'Alishan',
      'Gukeng / Yunlin',
      'Nantou / Guoxing',
      'Pingtung',
      'Taitung',
      'Tainan / Dongshan',
      'Hualien',
    ],
  },
  {
    id: 'philippines',
    country: 'Philippines',
    aliases: ['philippine', 'filipino'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [900, 1750],
    regions: [
      'Benguet / Atok',
      'Bukidnon',
      'Mt. Apo / Davao',
      'Cavite',
      'Batangas',
      'Sultan Kudarat',
    ],
  },
  {
    id: 'laos',
    country: 'Laos',
    aliases: ['laotian'],
    macroRegion: 'Asia & Pacific',
    typicalElevationM: [1050, 1400],
    regions: [
      'Bolaven Plateau',
      'Paksong',
      'Champasak',
      'Houaphanh',
    ],
  },
  {
    id: 'usa',
    country: 'USA (Hawaii / California)',
    aliases: ['usa', 'united states', 'hawaii', 'california'],
    macroRegion: 'Caribbean & North America',
    typicalElevationM: [350, 1050],
    regions: [
      'Hawaii Kona',
      "Hawaii Ka'u",
      'Hawaii Maui',
      'Hawaii Oahu',
      'California Santa Barbara',
      'California San Diego',
    ],
  },
  {
    id: 'puerto_rico',
    country: 'Puerto Rico',
    aliases: ['puerto rican'],
    macroRegion: 'Caribbean & North America',
    typicalElevationM: [600, 1100],
    regions: [
      'Yauco',
      'Adjuntas',
      'Jayuya',
      'Lares',
      'Maricao',
      'Utuado',
    ],
  },
  {
    id: 'jamaica',
    country: 'Jamaica',
    aliases: ['jamaican'],
    macroRegion: 'Caribbean & North America',
    typicalElevationM: [900, 1700],
    regions: [
      'Blue Mountain / St. Andrew',
      'Portland',
      'St. Thomas',
    ],
  },
  {
    id: 'dominican_republic',
    country: 'Dominican Republic',
    aliases: ['dominican'],
    macroRegion: 'Caribbean & North America',
    typicalElevationM: [950, 1550],
    regions: [
      'Barahona',
      'Jarabacoa',
      'Cibao',
      'Ocoa',
      'Juncalito',
    ],
  },
  {
    id: 'multi_origin_blend',
    country: 'Multi-Origin Blend',
    aliases: ['blend', 'house blend', 'multi-origin'],
    macroRegion: 'Blend',
    typicalElevationM: [1200, 1900],
    regions: [
      'Seasonal House Blend',
      'Africa + Latin America',
      'Latin America Blend',
      'East Africa Blend',
      'Espresso Blend',
      'Half-Caf Blend',
    ],
  },
];

// ---------------------------------------------------------------------------
// 2. Specialty Varietal, Bag Weight, Elevation & Tasting-Note Catalogs
// ---------------------------------------------------------------------------

export interface SpecialtyVarietalCatalogEntry {
  id: string;
  label: string;
  group:
    | 'floral_competition'
    | 'bourbon_typica_lineage'
    | 'kenyan_ethiopian'
    | 'modern_hybrid'
    | 'low_caffeine_rare_species'
    | 'non_arabica_or_blend';
  species: CoffeeSpecies;
  aliases: readonly string[];
}

export const SPECIALTY_VARIETAL_CATALOG: readonly SpecialtyVarietalCatalogEntry[] = [
  { id: 'gesha', label: 'Gesha / Geisha', group: 'floral_competition', species: 'arabica', aliases: ['geisha', 'gesha', 'panama geisha'] },
  { id: 'pink_bourbon', label: 'Pink Bourbon', group: 'floral_competition', species: 'arabica', aliases: ['bourbon rosado', 'rosado'] },
  { id: 'chiroso', label: 'Chiroso', group: 'floral_competition', species: 'arabica', aliases: ['caturra chiroso'] },
  { id: 'sidra', label: 'Sidra', group: 'floral_competition', species: 'arabica', aliases: ['bourbon sidra', 'sydra'] },
  { id: 'wush_wush', label: 'Wush Wush', group: 'floral_competition', species: 'arabica', aliases: ['wushwush'] },
  { id: 'sudan_rume', label: 'Sudan Rume', group: 'floral_competition', species: 'arabica', aliases: ['rume sudan'] },
  { id: 'pacamara', label: 'Pacamara', group: 'floral_competition', species: 'arabica', aliases: ['yellow pacamara', 'red pacamara'] },
  { id: 'maragogipe', label: 'Maragogipe', group: 'floral_competition', species: 'arabica', aliases: ['maragogype', 'elephant bean', 'maracaturra'] },
  { id: 'ethiopian_landrace', label: 'Ethiopian Landrace / Heirloom', group: 'kenyan_ethiopian', species: 'arabica', aliases: ['heirloom', 'ethiopian heirloom', '74110', '74112', '74158', 'kurume', 'daga', 'wolisho'] },
  { id: 'sl28', label: 'SL28', group: 'kenyan_ethiopian', species: 'arabica', aliases: ['sl-28', 'sl 28'] },
  { id: 'sl34', label: 'SL34', group: 'kenyan_ethiopian', species: 'arabica', aliases: ['sl-34', 'sl 34'] },
  { id: 'sl14', label: 'SL14', group: 'kenyan_ethiopian', species: 'arabica', aliases: ['sl-14', 'sl 14'] },
  { id: 'ruiru_11', label: 'Ruiru 11', group: 'kenyan_ethiopian', species: 'arabica', aliases: ['ruiru'] },
  { id: 'batian', label: 'Batian', group: 'kenyan_ethiopian', species: 'arabica', aliases: [] },
  { id: 'red_bourbon', label: 'Red Bourbon', group: 'bourbon_typica_lineage', species: 'arabica', aliases: [] },
  { id: 'yellow_bourbon', label: 'Yellow Bourbon', group: 'bourbon_typica_lineage', species: 'arabica', aliases: [] },
  { id: 'orange_bourbon', label: 'Orange Bourbon', group: 'bourbon_typica_lineage', species: 'arabica', aliases: [] },
  { id: 'bourbon', label: 'Bourbon', group: 'bourbon_typica_lineage', species: 'arabica', aliases: [] },
  { id: 'typica', label: 'Typica', group: 'bourbon_typica_lineage', species: 'arabica', aliases: ['tipica', 'mejorado', 'typica mejorado'] },
  { id: 'caturra', label: 'Caturra', group: 'bourbon_typica_lineage', species: 'arabica', aliases: ['red caturra', 'yellow caturra'] },
  { id: 'catuai', label: 'Catuai', group: 'bourbon_typica_lineage', species: 'arabica', aliases: ['red catuai', 'yellow catuai'] },
  { id: 'java', label: 'Java', group: 'bourbon_typica_lineage', species: 'arabica', aliases: ['abyssinia'] },
  { id: 'pacas', label: 'Pacas', group: 'bourbon_typica_lineage', species: 'arabica', aliases: [] },
  { id: 'villa_sarchi', label: 'Villa Sarchi', group: 'bourbon_typica_lineage', species: 'arabica', aliases: ['sarchi'] },
  { id: 'mundo_novo', label: 'Mundo Novo', group: 'bourbon_typica_lineage', species: 'arabica', aliases: [] },
  { id: 'mokka', label: 'Mokka', group: 'bourbon_typica_lineage', species: 'arabica', aliases: ['moka', 'mocha varietal'] },
  { id: 'tabi', label: 'Tabi', group: 'modern_hybrid', species: 'arabica', aliases: [] },
  { id: 'castillo', label: 'Castillo', group: 'modern_hybrid', species: 'arabica', aliases: ['cenicafe 1'] },
  { id: 'colombia_var', label: 'Colombia', group: 'modern_hybrid', species: 'arabica', aliases: ['variedad colombia'] },
  { id: 'marsellesa', label: 'Marsellesa', group: 'modern_hybrid', species: 'arabica', aliases: [] },
  { id: 'catimor', label: 'Catimor', group: 'modern_hybrid', species: 'arabica', aliases: ['t8667', 'catimor 129'] },
  { id: 'sarchimor', label: 'Sarchimor', group: 'modern_hybrid', species: 'arabica', aliases: ['obata', 'parainema', 'iapar 59'] },
  { id: 'starmaya', label: 'Starmaya', group: 'modern_hybrid', species: 'arabica', aliases: [] },
  { id: 'centroamericano', label: 'Centroamericano', group: 'modern_hybrid', species: 'arabica', aliases: ['h1'] },
  { id: 'laurina', label: 'Laurina ( Bourbon Pointu )', group: 'low_caffeine_rare_species', species: 'arabica', aliases: ['laurina', 'bourbon pointu', 'aramosa'] },
  { id: 'eugenioides', label: 'Coffea Eugenioides', group: 'low_caffeine_rare_species', species: 'arabica', aliases: ['eugenioides'] },
  { id: 'fine_robusta', label: 'Fine Robusta (Canephora)', group: 'non_arabica_or_blend', species: 'robusta', aliases: ['robusta', 'canephora', 'conilon'] },
  { id: 'liberica', label: 'Coffea Liberica', group: 'non_arabica_or_blend', species: 'liberica', aliases: ['liberica', 'barako'] },
  { id: 'excelsa', label: 'Coffea Excelsa', group: 'non_arabica_or_blend', species: 'excelsa', aliases: ['excelsa', 'dewevrei'] },
  { id: 'field_blend', label: 'Field Blend / Mixed Cultivars', group: 'non_arabica_or_blend', species: 'arabica', aliases: ['field blend', 'mixed varietals'] },
];

/** Canonical retail specialty coffee bag weights in grams. */
export const BAG_WEIGHT_PRESETS_G = [
  100,
  150,
  200,
  250,
  300,
  310,
  340,
  454,
  1000,
  2268,
] as const;

export interface BagWeightPresetOption {
  grams: number;
  label: string;
  secondaryLabel: string;
}

export const BAG_WEIGHT_PRESET_OPTIONS: readonly BagWeightPresetOption[] = [
  { grams: 100, label: '100 g', secondaryLabel: '3.5 oz Competition / Sample' },
  { grams: 150, label: '150 g', secondaryLabel: '5.3 oz Micro-Lot Tin' },
  { grams: 200, label: '200 g', secondaryLabel: '7.0 oz Specialty Box' },
  { grams: 250, label: '250 g', secondaryLabel: '8.8 oz International Standard' },
  { grams: 300, label: '300 g', secondaryLabel: '10.5 oz Roaster Bag' },
  { grams: 310, label: '310 g', secondaryLabel: '10.9 oz Modern US Bag' },
  { grams: 340, label: '340 g', secondaryLabel: '12 oz Classic US Bag' },
  { grams: 454, label: '454 g', secondaryLabel: '1 lb Bag' },
  { grams: 1000, label: '1,000 g', secondaryLabel: '1 kg Barista Bag' },
  { grams: 2268, label: '2,268 g', secondaryLabel: '5 lb Bulk Bag' },
];

export interface ElevationPresetOption {
  meters: number;
  label: string;
  elevationClass: ElevationClass;
  hint: string;
}

export const ELEVATION_PRESETS_M: readonly ElevationPresetOption[] = [
  { meters: 950, label: '950 m (~3,100 ft)', elevationClass: 'low', hint: 'Lowland / Island / Brazil Cerrado' },
  { meters: 1200, label: '1,200 m (~3,950 ft)', elevationClass: 'mid', hint: 'Mid-elevation sweet chocolate & nut' },
  { meters: 1450, label: '1,450 m (~4,750 ft)', elevationClass: 'mid', hint: 'Classic Central & South America' },
  { meters: 1650, label: '1,650 m (~5,400 ft)', elevationClass: 'high', hint: 'Strictly Hard Bean (SHB) high density' },
  { meters: 1850, label: '1,850 m (~6,070 ft)', elevationClass: 'high', hint: 'High-grown Kenya / Huila / Antigua' },
  { meters: 2050, label: '2,050 m (~6,725 ft)', elevationClass: 'very_high', hint: 'Very high Ethiopia / Panama / Nariño' },
  { meters: 2250, label: '2,250 m (~7,380 ft)', elevationClass: 'very_high', hint: 'Extreme-altitude Guji / Yemen / Loja' },
];

export interface BagTastingNoteGroup {
  id: string;
  label: string;
  colorHex: string;
  notes: readonly string[];
}

export const BAG_TASTING_NOTE_GROUPS: readonly BagTastingNoteGroup[] =
  FLAVOR_WHEEL_FAMILIES.map((fam) => ({
    id: fam.id,
    label: fam.label,
    colorHex: fam.colorHex,
    notes: fam.notes,
  }));

// ---------------------------------------------------------------------------
// 3. Fast Diacritic-Safe Lookup Indexes & Region <-> Country Inference
// ---------------------------------------------------------------------------

const ORIGIN_BY_NORM = new Map<string, CoffeeOriginCatalogEntry>();
const REGION_TO_COUNTRY = new Map<
  string,
  { country: string; canonicalRegion: string }
>();

for (const entry of COFFEE_ORIGIN_CATALOG) {
  ORIGIN_BY_NORM.set(normalizeCoffeeSearchText(entry.country), entry);
  ORIGIN_BY_NORM.set(normalizeCoffeeSearchText(entry.id), entry);
  for (const alias of entry.aliases) {
    ORIGIN_BY_NORM.set(normalizeCoffeeSearchText(alias), entry);
  }
  for (const region of entry.regions) {
    const fullNorm = normalizeCoffeeSearchText(region);
    if (fullNorm && !REGION_TO_COUNTRY.has(fullNorm)) {
      REGION_TO_COUNTRY.set(fullNorm, {
        country: entry.country,
        canonicalRegion: region,
      });
    }
    // Also index slash sub-tokens (e.g. "Lâm Đồng / Đà Lạt" -> "lam dong" and "da lat")
    for (const part of region.split(/\s*\/\s*/)) {
      const partNorm = normalizeCoffeeSearchText(part);
      if (partNorm.length >= 3 && !REGION_TO_COUNTRY.has(partNorm)) {
        REGION_TO_COUNTRY.set(partNorm, {
          country: entry.country,
          canonicalRegion: region,
        });
      }
    }
  }
}

/** Extra town/sub-district aliases for reliable region -> country inference. */
const SUBREGION_COUNTRY_ALIASES: ReadonlyArray<
  readonly [string, string, string]
> = [
  ['konga', 'Ethiopia', 'Yirgacheffe'],
  ['aricha', 'Ethiopia', 'Yirgacheffe'],
  ['chelelektu', 'Ethiopia', 'Yirgacheffe'],
  ['idido', 'Ethiopia', 'Yirgacheffe'],
  ['banko gotiti', 'Ethiopia', 'Gedeb'],
  ['halo beriti', 'Ethiopia', 'Gedeb'],
  ['bensa', 'Ethiopia', 'Sidama'],
  ['bombe', 'Ethiopia', 'Sidama'],
  ['shantawene', 'Ethiopia', 'Sidama'],
  ['kercha', 'Ethiopia', 'Guji'],
  ['gesha village', 'Ethiopia', 'Bench Maji / Gesha Village'],
  ['san agustin', 'Colombia', 'Huila'],
  ['palestina', 'Colombia', 'Huila'],
  ['bruselas', 'Colombia', 'Huila'],
  ['buesaco', 'Colombia', 'Nariño'],
  ['la union', 'Colombia', 'Nariño'],
  ['piendamo', 'Colombia', 'Cauca'],
  ['popayan', 'Colombia', 'Cauca'],
  ['jardín', 'Colombia', 'Antioquia'],
  ['urrao', 'Colombia', 'Antioquia'],
  ['othaya', 'Kenya', 'Nyeri'],
  ['karatina', 'Kenya', 'Nyeri'],
  ['gichugu', 'Kenya', 'Kirinyaga'],
  ['santa maria de dota', 'Costa Rica', 'Dota'],
  ['naranjo', 'Costa Rica', 'West Valley'],
  ['la libertad', 'Guatemala', 'Huehuetenango'],
  ['hoja blanca', 'Guatemala', 'Huehuetenango'],
  ['kona', 'USA (Hawaii / California)', 'Hawaii Kona'],
  ['gayo', 'Indonesia', 'Sumatra Aceh / Gayo'],
  ['mandheling', 'Indonesia', 'Sumatra Mandheling'],
  ['toraja', 'Indonesia', 'Sulawesi Toraja'],
  ['kintamani', 'Indonesia', 'Bali Kintamani'],
  ['da lat', 'Vietnam', 'Lâm Đồng / Đà Lạt'],
  ['dalat', 'Vietnam', 'Lâm Đồng / Đà Lạt'],
  ['cau dat', 'Vietnam', 'Cầu Đất'],
  ['buon ma thuot', 'Vietnam', 'Đắk Lắk / Buôn Ma Thuột'],
  ['khe sanh', 'Vietnam', 'Quảng Trị / Khe Sanh'],
];

for (const [alias, country, canonicalRegion] of SUBREGION_COUNTRY_ALIASES) {
  const norm = normalizeCoffeeSearchText(alias);
  if (norm && !REGION_TO_COUNTRY.has(norm)) {
    REGION_TO_COUNTRY.set(norm, { country, canonicalRegion });
  }
}

/**
 * Look up an origin catalog entry by country name, ID, or alias (diacritic-insensitive).
 */
export function findOriginCatalogEntry(
  originOrCountry: string | undefined,
): CoffeeOriginCatalogEntry | undefined {
  if (!originOrCountry || !originOrCountry.trim()) return undefined;
  return ORIGIN_BY_NORM.get(normalizeCoffeeSearchText(originOrCountry));
}

/**
 * Return the producing regions for a selected origin country (or `[]` when unknown).
 */
export function getRegionsForOrigin(
  originOrCountry: string | undefined,
): readonly string[] {
  return findOriginCatalogEntry(originOrCountry)?.regions ?? [];
}

/**
 * Infer the canonical producing country from a region or sub-district name
 * (e.g. `"Huila"` -> `"Colombia"`, `"Nariño"` / `"Narino"` -> `"Colombia"`,
 * `"Yirgacheffe"` -> `"Ethiopia"`, `"Đà Lạt"` / `"Da Lat"` -> `"Vietnam"`).
 */
export function inferCountryFromRegion(
  region: string | undefined,
): string | undefined {
  if (!region || !region.trim()) return undefined;
  const norm = normalizeCoffeeSearchText(region);
  if (!norm) return undefined;

  const exact = REGION_TO_COUNTRY.get(norm);
  if (exact) return exact.country;

  // Check comma/slash sub-segments (e.g. "Worka Sakaro, Gedeb" -> "Ethiopia")
  for (const seg of region.split(/[,;/()–—-]+/)) {
    const segNorm = normalizeCoffeeSearchText(seg);
    if (!segNorm) continue;
    const hit = REGION_TO_COUNTRY.get(segNorm);
    if (hit) return hit.country;
  }

  // Word-boundary match for longer multi-word region strings (e.g. "Finca El Paraiso Cauca")
  const padded = ` ${norm} `;
  let bestCountry: string | undefined;
  let bestLen = 0;
  for (const [keyNorm, info] of REGION_TO_COUNTRY.entries()) {
    if (
      keyNorm.length >= 4 &&
      padded.includes(` ${keyNorm} `) &&
      keyNorm.length > bestLen
    ) {
      bestCountry = info.country;
      bestLen = keyNorm.length;
    }
  }
  return bestCountry;
}

function formatExtractedRegionCasing(
  rawRegion: string,
  matchedCountry?: string,
): string {
  const trimmed = rawRegion.trim();
  if (!trimmed) return '';
  const norm = normalizeCoffeeSearchText(trimmed);
  const hit = norm ? REGION_TO_COUNTRY.get(norm) : undefined;
  if (hit && (!matchedCountry || hit.country === matchedCountry)) {
    return hit.canonicalRegion;
  }
  // Convert SHOUTY ALL-CAPS region strings ("SANTA ELENA ESTATE" -> "Santa Elena Estate")
  if (
    trimmed.length >= 4 &&
    trimmed === trimmed.toUpperCase() &&
    /[A-Z]{2}/.test(trimmed)
  ) {
    const lowerMinor = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'and', 'of']);
    return trimmed
      .toLowerCase()
      .split(/\s+/)
      .map((word, idx) =>
        idx > 0 && lowerMinor.has(word)
          ? word
          : word.charAt(0).toUpperCase() + word.slice(1),
      )
      .join(' ');
  }
  return trimmed;
}

const LEADING_COUNTRY_PREFIXES: ReadonlyArray<{
  prefixRe: RegExp;
  country: string;
}> = (() => {
  const candidates: Array<{ token: string; country: string }> = [];
  for (const entry of COFFEE_ORIGIN_CATALOG) {
    if (entry.id === 'multi_origin_blend') continue;
    candidates.push({ token: entry.country, country: entry.country });
    for (const alias of entry.aliases) {
      // Only use noun-form country names/aliases (not adjectives like "colombian" which precede process/varietal)
      if (
        alias === 'columbia' ||
        alias === 'brasil' ||
        alias === 'viet nam' ||
        alias === 'east timor' ||
        alias === 'usa' ||
        alias === 'united states' ||
        alias === 'drc' ||
        alias === 'congo' ||
        alias === 'png'
      ) {
        candidates.push({ token: alias, country: entry.country });
      }
    }
  }
  candidates.sort((a, b) => b.token.length - a.token.length);
  return candidates.map(({ token, country }) => ({
    prefixRe: new RegExp(
      `^${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(.+)$`,
      'i',
    ),
    country,
  }));
})();

const NON_REGION_TAILS_RE =
  /^(?:coffee|beans?|blend|single\s+origin|washed|natural|honey|anaerobic|decaf|light|medium|dark|roast|arabica|robusta)$/i;

/**
 * Normalize a standalone origin/country string (e.g. `"Columbia"` -> `"Colombia"`,
 * `"COSTA RICA"` -> `"Costa Rica"`) while preserving multi-origin or custom strings verbatim.
 */
export function canonicalizeOriginCountry(
  rawOrigin: string | undefined,
): string {
  if (!rawOrigin || !rawOrigin.trim()) return '';
  const trimmed = rawOrigin.trim();
  const entry = findOriginCatalogEntry(trimmed);
  return entry ? entry.country : trimmed;
}

/**
 * Split a combined origin string such as `"Colombia, Huila"`, `"El Salvador | Don Jaime"`,
 * `"COSTA RICA SANTA ELENA ESTATE"`, `"Ethiopia - Yirgacheffe"`, `"Kenya (Nyeri)"`,
 * or reversed `"Huila, Colombia"` into `{ country, region }`.
 *
 * Safely returns `null` on pure single countries (`"Columbia"`, `"Costa Rica"`) and
 * multi-country blends (`"Ethiopia, Colombia"`)!
 */
export function splitCombinedOriginAndRegion(
  rawOrigin: string | undefined,
): { country: string; region: string } | null {
  if (!rawOrigin || !rawOrigin.trim()) return null;
  const trimmed = rawOrigin.trim();

  // Pure country name or alias with no region attached -> do not split
  if (findOriginCatalogEntry(trimmed)) return null;

  // Pattern 1: "Country (Region)"
  const parenMatch = trimmed.match(/^([^(]+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const left = parenMatch[1]!.trim();
    const right = parenMatch[2]!.trim();
    const leftEntry = findOriginCatalogEntry(left);
    const rightEntry = findOriginCatalogEntry(right);
    if (leftEntry && !rightEntry && right.length >= 2) {
      return {
        country: leftEntry.country,
        region: formatExtractedRegionCasing(right, leftEntry.country),
      };
    }
  }

  // Pattern 2: Delimited "Country, Region", "Country | Region", "Country - Region", "Country / Region", or "Region, Country"
  const parts = trimmed
    .split(/\s*(?:,|;|\/|\||—|–|\s-\s)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const first = parts[0]!;
    const rest = parts.slice(1);
    const firstCountry = findOriginCatalogEntry(first);
    const allCountries = parts.every(
      (p) => findOriginCatalogEntry(p) !== undefined,
    );
    // Never mis-split a multi-origin blend ("Ethiopia, Colombia") as Country + Region!
    if (allCountries) return null;

    if (firstCountry) {
      return {
        country: firstCountry.country,
        region: formatExtractedRegionCasing(
          rest.join(', '),
          firstCountry.country,
        ),
      };
    }

    const last = parts[parts.length - 1]!;
    const lastCountry = findOriginCatalogEntry(last);
    if (lastCountry) {
      return {
        country: lastCountry.country,
        region: formatExtractedRegionCasing(
          parts.slice(0, -1).join(', '),
          lastCountry.country,
        ),
      };
    }
  }

  // Pattern 3: Space-separated leading country + region/estate ("COSTA RICA SANTA ELENA ESTATE", "Columbia Huila")
  for (const { prefixRe, country } of LEADING_COUNTRY_PREFIXES) {
    const m = trimmed.match(prefixRe);
    if (!m) continue;
    const tail = m[1]!.replace(/^[-–—:|,\s]+/, '').trim();
    if (
      tail.length >= 2 &&
      !NON_REGION_TAILS_RE.test(tail) &&
      !findOriginCatalogEntry(tail)
    ) {
      return {
        country,
        region: formatExtractedRegionCasing(tail, country),
      };
    }
  }

  return null;
}

/**
 * Factory for a clean, zero-residue blank CoffeeBag draft when the user clicks
 * "Clear Coffee Info / Start Fresh" on Coffee Entry (`#/entry`).
 */
export function createBlankCoffeeBagDraft(): Partial<CoffeeBag> {
  return {
    roaster: '',
    name: '',
    origin: '',
    region: '',
    varietal: '',
    species: 'arabica',
    blend: false,
    roastLevel: 'unknown',
    process: 'unknown',
    decaf: false,
    decafProcess: 'none',
    elevationClass: 'unknown',
    elevationM: undefined,
    roastDate: undefined,
    bagNotes: [],
    bagNotesRaw: '',
    bagWeightG: undefined,
    remainingG: undefined,
    price: undefined,
    currency: '$',
    roasterUrl: undefined,
    isFrozen: false,
    frozenDate: undefined,
  };
}
