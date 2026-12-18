/* Sample reference data for development and demos. Prices are indicative sample values, not OEM price lists. */
import type { BodyType, FuelType, Transmission } from '@prisma/client';

export const STATES: Array<[string, string, string]> = [
  ['MH', 'Maharashtra', 'महाराष्ट्र'], ['KA', 'Karnataka', 'कर्नाटक'], ['DL', 'Delhi', 'दिल्ली'], ['TN', 'Tamil Nadu', 'तमिलनाडु'],
  ['GJ', 'Gujarat', 'गुजरात'], ['TS', 'Telangana', 'तेलंगाना'], ['UP', 'Uttar Pradesh', 'उत्तर प्रदेश'], ['WB', 'West Bengal', 'पश्चिम बंगाल'],
  ['RJ', 'Rajasthan', 'राजस्थान'], ['HR', 'Haryana', 'हरियाणा'], ['KL', 'Kerala', 'केरल'], ['PB', 'Punjab', 'पंजाब'],
];

// name, nameHi, state, lat, lng, popular, [pincode, area, lat, lng][]
export const CITIES: Array<[string, string, string, number, number, boolean, Array<[string, string, number, number]>]> = [
  ['Mumbai', 'मुंबई', 'MH', 19.076, 72.8777, true, [['400001', 'Fort', 18.9388, 72.8354], ['400050', 'Bandra West', 19.0596, 72.8295], ['400076', 'Powai', 19.1176, 72.906]]],
  ['Pune', 'पुणे', 'MH', 18.5204, 73.8567, true, [['411001', 'Camp', 18.5167, 73.8792], ['411045', 'Baner', 18.559, 73.7868], ['411057', 'Hinjewadi', 18.5913, 73.7389], ['411014', 'Viman Nagar', 18.5679, 73.9143]]],
  ['Thane', 'ठाणे', 'MH', 19.2183, 72.9781, false, [['400601', 'Thane West', 19.1943, 72.9702]]],
  ['Nagpur', 'नागपुर', 'MH', 21.1458, 79.0882, false, [['440001', 'Sitabuldi', 21.1466, 79.0849]]],
  ['Bengaluru', 'बेंगलुरु', 'KA', 12.9716, 77.5946, true, [['560001', 'MG Road', 12.9756, 77.6066], ['560034', 'Koramangala', 12.9352, 77.6245], ['560066', 'Whitefield', 12.9698, 77.75]]],
  ['Mysuru', 'मैसूर', 'KA', 12.2958, 76.6394, false, [['570001', 'Mysuru City', 12.3051, 76.6551]]],
  ['New Delhi', 'नई दिल्ली', 'DL', 28.6139, 77.209, true, [['110001', 'Connaught Place', 28.6315, 77.2167], ['110017', 'Malviya Nagar', 28.5355, 77.2101], ['110085', 'Rohini', 28.7041, 77.1025]]],
  ['Gurugram', 'गुरुग्राम', 'HR', 28.4595, 77.0266, true, [['122001', 'Gurugram', 28.4595, 77.0266], ['122018', 'Sohna Road', 28.4089, 77.0422]]],
  ['Chennai', 'चेन्नई', 'TN', 13.0827, 80.2707, true, [['600001', 'George Town', 13.0878, 80.2785], ['600040', 'Anna Nagar', 13.085, 80.2101]]],
  ['Coimbatore', 'कोयंबटूर', 'TN', 11.0168, 76.9558, false, [['641001', 'Coimbatore', 11.0168, 76.9558]]],
  ['Ahmedabad', 'अहमदाबाद', 'GJ', 23.0225, 72.5714, true, [['380001', 'Ahmedabad', 23.0225, 72.5714], ['380054', 'Bodakdev', 23.0365, 72.5115]]],
  ['Surat', 'सूरत', 'GJ', 21.1702, 72.8311, false, [['395001', 'Surat', 21.1959, 72.8302]]],
  ['Hyderabad', 'हैदराबाद', 'TS', 17.385, 78.4867, true, [['500001', 'Abids', 17.3924, 78.4728], ['500081', 'Madhapur', 17.4483, 78.3915]]],
  ['Lucknow', 'लखनऊ', 'UP', 26.8467, 80.9462, false, [['226001', 'Hazratganj', 26.8506, 80.9462]]],
  ['Noida', 'नोएडा', 'UP', 28.5355, 77.391, true, [['201301', 'Noida', 28.5706, 77.3261]]],
  ['Kolkata', 'कोलकाता', 'WB', 22.5726, 88.3639, true, [['700001', 'BBD Bagh', 22.5726, 88.3511], ['700091', 'Salt Lake', 22.5867, 88.4171]]],
  ['Jaipur', 'जयपुर', 'RJ', 26.9124, 75.7873, true, [['302001', 'Jaipur', 26.9124, 75.7873]]],
  ['Kochi', 'कोच्चि', 'KL', 9.9312, 76.2673, false, [['682001', 'Fort Kochi', 9.9658, 76.2421]]],
  ['Chandigarh', 'चंडीगढ़', 'PB', 30.7333, 76.7794, false, [['160017', 'Sector 17', 30.7398, 76.7827]]],
];

// state, fuel|null, min ₹, max ₹|null, rate %, flat fee ₹
export const ROAD_TAX: Array<[string, FuelType | null, number, number | null, number, number]> = [
  ['MH', 'PETROL', 0, 1_000_000, 11, 6000], ['MH', 'PETROL', 1_000_000, 2_000_000, 12, 6000], ['MH', 'PETROL', 2_000_000, null, 13, 6000],
  ['MH', 'DIESEL', 0, 1_000_000, 13, 6000], ['MH', 'DIESEL', 1_000_000, 2_000_000, 14, 6000], ['MH', 'DIESEL', 2_000_000, null, 15, 6000],
  ['MH', 'CNG', 0, null, 7, 6000], ['MH', 'ELECTRIC', 0, null, 0, 3000],
  ['KA', null, 0, 500_000, 13, 7000], ['KA', null, 500_000, 1_000_000, 14, 7000], ['KA', null, 1_000_000, 2_000_000, 17, 7000], ['KA', null, 2_000_000, null, 18, 7000], ['KA', 'ELECTRIC', 0, null, 0, 3000],
  ['DL', 'PETROL', 0, 600_000, 4, 5000], ['DL', 'PETROL', 600_000, 1_000_000, 7, 5000], ['DL', 'PETROL', 1_000_000, null, 10, 5000],
  ['DL', 'DIESEL', 0, 600_000, 5, 5000], ['DL', 'DIESEL', 600_000, 1_000_000, 8.75, 5000], ['DL', 'DIESEL', 1_000_000, null, 12.5, 5000], ['DL', 'ELECTRIC', 0, null, 0, 2000],
  ['TN', null, 0, 1_000_000, 10, 6000], ['TN', null, 1_000_000, null, 15, 6000], ['TN', 'ELECTRIC', 0, null, 0, 3000],
  ['GJ', null, 0, null, 6, 5000], ['TS', null, 0, 500_000, 13, 6000], ['TS', null, 500_000, 1_000_000, 14, 6000], ['TS', null, 1_000_000, null, 17, 6000],
  ['UP', null, 0, 1_000_000, 8, 5000], ['UP', null, 1_000_000, null, 10, 5000], ['WB', null, 0, 1_000_000, 10, 5000], ['WB', null, 1_000_000, null, 12, 5000],
  ['RJ', null, 0, null, 10, 5000], ['HR', null, 0, 1_000_000, 8, 5000], ['HR', null, 1_000_000, null, 10, 5000], ['KL', null, 0, null, 11, 5000], ['PB', null, 0, null, 9, 5000],
];

interface V { name: string; fuel: FuelType; trans: Transmission; cc?: number; kwh?: number; bhp: number; nm: number; seats: number; kmpl?: number; range?: number; price: number; features: string[] }
interface M { name: string; body: BodyType; desc: string; gen: [string, number]; length: number; width: number; height: number; wheelbase: number; boot: number; ncap?: number; variants: V[] }

const BASIC = ['Dual front airbags', 'ABS with EBD', 'Rear parking sensors', 'Power windows', 'Central locking'];
const MID = [...BASIC, 'Touchscreen infotainment', 'Android Auto & Apple CarPlay', 'Steering-mounted controls', 'Automatic climate control', 'Rear camera'];
const TOP = [...MID, 'Sunroof', 'Six airbags', 'Wireless charger', 'Cruise control', 'LED headlamps', 'Alloy wheels', 'Connected car tech'];
const LUX = [...TOP, 'Ventilated front seats', '360-degree camera', 'ADAS Level 2', 'Panoramic sunroof', 'Powered driver seat'];

export const CATALOG: Array<{ brand: string; country: string; models: M[] }> = [
  {
    brand: 'Maruti Suzuki', country: 'India', models: [
      { name: 'Swift', body: 'HATCHBACK', desc: 'A fun-to-drive, fuel-efficient city hatchback.', gen: ['4th Gen', 2024], length: 3860, width: 1735, height: 1520, wheelbase: 2450, boot: 265, ncap: 4, variants: [
        { name: 'LXI', fuel: 'PETROL', trans: 'MANUAL', cc: 1197, bhp: 80, nm: 112, seats: 5, kmpl: 24.8, price: 649_000, features: BASIC },
        { name: 'VXI', fuel: 'PETROL', trans: 'MANUAL', cc: 1197, bhp: 80, nm: 112, seats: 5, kmpl: 24.8, price: 729_000, features: MID },
        { name: 'VXI AMT', fuel: 'PETROL', trans: 'AMT', cc: 1197, bhp: 80, nm: 112, seats: 5, kmpl: 25.75, price: 779_000, features: MID },
        { name: 'VXI CNG', fuel: 'CNG', trans: 'MANUAL', cc: 1197, bhp: 69, nm: 102, seats: 5, kmpl: 32.85, price: 819_000, features: MID },
        { name: 'ZXI Plus AMT', fuel: 'PETROL', trans: 'AMT', cc: 1197, bhp: 80, nm: 112, seats: 5, kmpl: 25.75, price: 949_000, features: TOP },
      ] },
      { name: 'Baleno', body: 'HATCHBACK', desc: 'Spacious premium hatchback with a feature-rich cabin.', gen: ['2nd Gen', 2022], length: 3990, width: 1745, height: 1500, wheelbase: 2520, boot: 318, variants: [
        { name: 'Delta', fuel: 'PETROL', trans: 'MANUAL', cc: 1197, bhp: 89, nm: 113, seats: 5, kmpl: 22.35, price: 754_000, features: MID },
        { name: 'Zeta AMT', fuel: 'PETROL', trans: 'AMT', cc: 1197, bhp: 89, nm: 113, seats: 5, kmpl: 22.94, price: 894_000, features: TOP },
        { name: 'Alpha AMT', fuel: 'PETROL', trans: 'AMT', cc: 1197, bhp: 89, nm: 113, seats: 5, kmpl: 22.94, price: 989_000, features: TOP },
      ] },
      { name: 'Brezza', body: 'SUV', desc: 'Popular compact SUV with a strong-hybrid-free, efficient petrol engine.', gen: ['2nd Gen', 2022], length: 3995, width: 1790, height: 1685, wheelbase: 2500, boot: 328, ncap: 4, variants: [
        { name: 'LXI', fuel: 'PETROL', trans: 'MANUAL', cc: 1462, bhp: 102, nm: 137, seats: 5, kmpl: 17.38, price: 869_000, features: BASIC },
        { name: 'VXI CNG', fuel: 'CNG', trans: 'MANUAL', cc: 1462, bhp: 87, nm: 121, seats: 5, kmpl: 25.51, price: 1_064_000, features: MID },
        { name: 'ZXI AT', fuel: 'PETROL', trans: 'AUTOMATIC', cc: 1462, bhp: 102, nm: 137, seats: 5, kmpl: 19.8, price: 1_264_000, features: TOP },
      ] },
      { name: 'Ertiga', body: 'MUV', desc: 'Seven-seat family MPV with low running costs.', gen: ['2nd Gen', 2018], length: 4395, width: 1735, height: 1690, wheelbase: 2740, boot: 209, variants: [
        { name: 'VXI', fuel: 'PETROL', trans: 'MANUAL', cc: 1462, bhp: 102, nm: 137, seats: 7, kmpl: 20.51, price: 1_000_000, features: MID },
        { name: 'VXI CNG', fuel: 'CNG', trans: 'MANUAL', cc: 1462, bhp: 87, nm: 121, seats: 7, kmpl: 26.11, price: 1_100_000, features: MID },
        { name: 'ZXI Plus AT', fuel: 'PETROL', trans: 'AUTOMATIC', cc: 1462, bhp: 102, nm: 137, seats: 7, kmpl: 20.3, price: 1_323_000, features: TOP },
      ] },
      { name: 'Dzire', body: 'SEDAN', desc: 'India’s favourite compact sedan.', gen: ['4th Gen', 2024], length: 3995, width: 1735, height: 1525, wheelbase: 2450, boot: 382, ncap: 5, variants: [
        { name: 'VXI', fuel: 'PETROL', trans: 'MANUAL', cc: 1197, bhp: 80, nm: 112, seats: 5, kmpl: 24.79, price: 784_000, features: MID },
        { name: 'ZXI AMT', fuel: 'PETROL', trans: 'AMT', cc: 1197, bhp: 80, nm: 112, seats: 5, kmpl: 25.71, price: 939_000, features: TOP },
      ] },
    ],
  },
  {
    brand: 'Hyundai', country: 'South Korea', models: [
      { name: 'Creta', body: 'SUV', desc: 'Feature-loaded midsize SUV with petrol and diesel options.', gen: ['2nd Gen', 2020], length: 4330, width: 1790, height: 1635, wheelbase: 2610, boot: 433, variants: [
        { name: 'E', fuel: 'PETROL', trans: 'MANUAL', cc: 1497, bhp: 113, nm: 144, seats: 5, kmpl: 17.4, price: 1_111_000, features: MID },
        { name: 'S Plus Diesel', fuel: 'DIESEL', trans: 'MANUAL', cc: 1493, bhp: 114, nm: 250, seats: 5, kmpl: 21.8, price: 1_532_000, features: TOP },
        { name: 'SX IVT', fuel: 'PETROL', trans: 'CVT', cc: 1497, bhp: 113, nm: 144, seats: 5, kmpl: 17.7, price: 1_745_000, features: TOP },
        { name: 'SX O Diesel AT', fuel: 'DIESEL', trans: 'AUTOMATIC', cc: 1493, bhp: 114, nm: 250, seats: 5, kmpl: 19.1, price: 2_019_000, features: LUX },
      ] },
      { name: 'Venue', body: 'SUV', desc: 'Compact SUV with a turbo-petrol DCT option.', gen: ['1st Gen', 2019], length: 3995, width: 1770, height: 1617, wheelbase: 2500, boot: 350, variants: [
        { name: 'S', fuel: 'PETROL', trans: 'MANUAL', cc: 1197, bhp: 82, nm: 114, seats: 5, kmpl: 17.5, price: 894_000, features: MID },
        { name: 'SX Turbo DCT', fuel: 'PETROL', trans: 'DCT', cc: 998, bhp: 118, nm: 172, seats: 5, kmpl: 18.3, price: 1_301_000, features: TOP },
      ] },
      { name: 'i20', body: 'HATCHBACK', desc: 'Premium hatchback with a refined ride.', gen: ['3rd Gen', 2020], length: 3995, width: 1775, height: 1505, wheelbase: 2580, boot: 311, variants: [
        { name: 'Sportz', fuel: 'PETROL', trans: 'MANUAL', cc: 1197, bhp: 82, nm: 115, seats: 5, kmpl: 20.35, price: 838_000, features: MID },
        { name: 'Asta O IVT', fuel: 'PETROL', trans: 'CVT', cc: 1197, bhp: 87, nm: 115, seats: 5, kmpl: 19.65, price: 1_118_000, features: TOP },
      ] },
      { name: 'Verna', body: 'SEDAN', desc: 'Sharp-looking sedan with ADAS and turbo-petrol power.', gen: ['6th Gen', 2023], length: 4535, width: 1765, height: 1475, wheelbase: 2670, boot: 528, ncap: 5, variants: [
        { name: 'SX', fuel: 'PETROL', trans: 'MANUAL', cc: 1497, bhp: 113, nm: 144, seats: 5, kmpl: 18.6, price: 1_300_000, features: TOP },
        { name: 'SX O Turbo DCT', fuel: 'PETROL', trans: 'DCT', cc: 1482, bhp: 158, nm: 253, seats: 5, kmpl: 20.6, price: 1_748_000, features: LUX },
      ] },
    ],
  },
  {
    brand: 'Tata', country: 'India', models: [
      { name: 'Nexon', body: 'SUV', desc: 'Five-star-rated compact SUV available as petrol, diesel and CNG.', gen: ['2nd Gen', 2023], length: 3995, width: 1804, height: 1620, wheelbase: 2498, boot: 382, ncap: 5, variants: [
        { name: 'Smart', fuel: 'PETROL', trans: 'MANUAL', cc: 1199, bhp: 118, nm: 170, seats: 5, kmpl: 17.44, price: 800_000, features: MID },
        { name: 'Creative Diesel', fuel: 'DIESEL', trans: 'MANUAL', cc: 1497, bhp: 113, nm: 260, seats: 5, kmpl: 23.23, price: 1_150_000, features: TOP },
        { name: 'Fearless Plus DCA', fuel: 'PETROL', trans: 'DCT', cc: 1199, bhp: 118, nm: 170, seats: 5, kmpl: 17.01, price: 1_460_000, features: LUX },
      ] },
      { name: 'Nexon EV', body: 'SUV', desc: 'India’s best-selling electric SUV.', gen: ['2nd Gen', 2023], length: 3994, width: 1811, height: 1616, wheelbase: 2498, boot: 350, ncap: 5, variants: [
        { name: 'Creative MR', fuel: 'ELECTRIC', trans: 'AUTOMATIC', kwh: 30, bhp: 127, nm: 215, seats: 5, range: 275, price: 1_249_000, features: TOP },
        { name: 'Empowered Plus LR', fuel: 'ELECTRIC', trans: 'AUTOMATIC', kwh: 45, bhp: 143, nm: 215, seats: 5, range: 489, price: 1_729_000, features: LUX },
      ] },
      { name: 'Punch', body: 'SUV', desc: 'Micro SUV with high ground clearance and strong safety.', gen: ['1st Gen', 2021], length: 3827, width: 1742, height: 1615, wheelbase: 2445, boot: 366, ncap: 5, variants: [
        { name: 'Adventure', fuel: 'PETROL', trans: 'MANUAL', cc: 1199, bhp: 87, nm: 115, seats: 5, kmpl: 20.09, price: 712_000, features: MID },
        { name: 'Accomplished CNG', fuel: 'CNG', trans: 'MANUAL', cc: 1199, bhp: 72, nm: 103, seats: 5, kmpl: 26.99, price: 885_000, features: TOP },
      ] },
      { name: 'Harrier', body: 'SUV', desc: 'Bold five-seat SUV with a 2.0-litre diesel.', gen: ['2nd Gen', 2023], length: 4605, width: 1922, height: 1718, wheelbase: 2741, boot: 445, ncap: 5, variants: [
        { name: 'Pure', fuel: 'DIESEL', trans: 'MANUAL', cc: 1956, bhp: 168, nm: 350, seats: 5, kmpl: 16.8, price: 1_699_000, features: TOP },
        { name: 'Fearless Plus AT', fuel: 'DIESEL', trans: 'AUTOMATIC', cc: 1956, bhp: 168, nm: 350, seats: 5, kmpl: 14.6, price: 2_589_000, features: LUX },
      ] },
    ],
  },
  {
    brand: 'Mahindra', country: 'India', models: [
      { name: 'XUV700', body: 'SUV', desc: 'Powerful seven-seat SUV with ADAS.', gen: ['1st Gen', 2021], length: 4695, width: 1890, height: 1755, wheelbase: 2750, boot: 240, ncap: 5, variants: [
        { name: 'MX Diesel', fuel: 'DIESEL', trans: 'MANUAL', cc: 2184, bhp: 153, nm: 360, seats: 5, kmpl: 16.5, price: 1_459_000, features: MID },
        { name: 'AX7 Diesel AT', fuel: 'DIESEL', trans: 'AUTOMATIC', cc: 2184, bhp: 182, nm: 450, seats: 7, kmpl: 15.5, price: 2_399_000, features: LUX },
      ] },
      { name: 'Scorpio-N', body: 'SUV', desc: 'Rugged body-on-frame SUV with optional 4x4.', gen: ['1st Gen', 2022], length: 4662, width: 1917, height: 1857, wheelbase: 2750, boot: 460, ncap: 5, variants: [
        { name: 'Z4 Diesel', fuel: 'DIESEL', trans: 'MANUAL', cc: 2184, bhp: 130, nm: 300, seats: 7, kmpl: 15.4, price: 1_560_000, features: MID },
        { name: 'Z8 L Diesel AT', fuel: 'DIESEL', trans: 'AUTOMATIC', cc: 2184, bhp: 172, nm: 400, seats: 7, kmpl: 14.4, price: 2_369_000, features: LUX },
      ] },
      { name: 'Thar', body: 'SUV', desc: 'Iconic off-roader with 4x4.', gen: ['2nd Gen', 2020], length: 3985, width: 1820, height: 1855, wheelbase: 2450, boot: 0, ncap: 4, variants: [
        { name: 'LX Hard Top Diesel', fuel: 'DIESEL', trans: 'MANUAL', cc: 2184, bhp: 130, nm: 300, seats: 4, kmpl: 15.2, price: 1_449_000, features: MID },
        { name: 'LX Hard Top Petrol AT', fuel: 'PETROL', trans: 'AUTOMATIC', cc: 1997, bhp: 150, nm: 320, seats: 4, kmpl: 12.4, price: 1_660_000, features: TOP },
      ] },
    ],
  },
  {
    brand: 'Kia', country: 'South Korea', models: [
      { name: 'Seltos', body: 'SUV', desc: 'Stylish midsize SUV with multiple powertrains.', gen: ['1st Gen', 2019], length: 4365, width: 1800, height: 1645, wheelbase: 2610, boot: 433, variants: [
        { name: 'HTE', fuel: 'PETROL', trans: 'MANUAL', cc: 1497, bhp: 113, nm: 144, seats: 5, kmpl: 17, price: 1_099_000, features: MID },
        { name: 'HTX Diesel AT', fuel: 'DIESEL', trans: 'AUTOMATIC', cc: 1493, bhp: 114, nm: 250, seats: 5, kmpl: 19.1, price: 1_865_000, features: TOP },
      ] },
      { name: 'Sonet', body: 'SUV', desc: 'Compact SUV with segment-leading features.', gen: ['1st Gen', 2020], length: 3995, width: 1790, height: 1642, wheelbase: 2500, boot: 385, variants: [
        { name: 'HTK Plus', fuel: 'PETROL', trans: 'MANUAL', cc: 1197, bhp: 82, nm: 115, seats: 5, kmpl: 18.4, price: 919_000, features: MID },
        { name: 'GTX Plus Diesel AT', fuel: 'DIESEL', trans: 'AUTOMATIC', cc: 1493, bhp: 114, nm: 250, seats: 5, kmpl: 19, price: 1_469_000, features: LUX },
      ] },
      { name: 'Carens', body: 'MUV', desc: 'Versatile six/seven-seater family car.', gen: ['1st Gen', 2022], length: 4540, width: 1800, height: 1708, wheelbase: 2780, boot: 216, variants: [
        { name: 'Premium', fuel: 'PETROL', trans: 'MANUAL', cc: 1497, bhp: 113, nm: 144, seats: 7, kmpl: 15.7, price: 1_052_000, features: MID },
        { name: 'Luxury Plus Diesel AT', fuel: 'DIESEL', trans: 'AUTOMATIC', cc: 1493, bhp: 114, nm: 250, seats: 6, kmpl: 18.4, price: 1_945_000, features: LUX },
      ] },
    ],
  },
  {
    brand: 'Toyota', country: 'Japan', models: [
      { name: 'Innova Hycross', body: 'MUV', desc: 'Premium MPV with a strong-hybrid powertrain.', gen: ['1st Gen', 2022], length: 4755, width: 1850, height: 1795, wheelbase: 2850, boot: 300, variants: [
        { name: 'GX', fuel: 'PETROL', trans: 'CVT', cc: 1987, bhp: 172, nm: 205, seats: 8, kmpl: 16.13, price: 1_977_000, features: MID },
        { name: 'ZX Hybrid', fuel: 'HYBRID', trans: 'CVT', cc: 1987, bhp: 184, nm: 206, seats: 7, kmpl: 23.24, price: 3_034_000, features: LUX },
      ] },
      { name: 'Urban Cruiser Hyryder', body: 'SUV', desc: 'Midsize SUV offering a frugal strong hybrid.', gen: ['1st Gen', 2022], length: 4365, width: 1795, height: 1645, wheelbase: 2600, boot: 373, variants: [
        { name: 'S', fuel: 'PETROL', trans: 'MANUAL', cc: 1462, bhp: 102, nm: 137, seats: 5, kmpl: 21.12, price: 1_214_000, features: MID },
        { name: 'V Hybrid', fuel: 'HYBRID', trans: 'CVT', cc: 1490, bhp: 114, nm: 122, seats: 5, kmpl: 27.97, price: 1_999_000, features: LUX },
      ] },
      { name: 'Fortuner', body: 'SUV', desc: 'Full-size body-on-frame SUV.', gen: ['2nd Gen', 2016], length: 4795, width: 1855, height: 1835, wheelbase: 2745, boot: 296, variants: [
        { name: '4x2 Diesel AT', fuel: 'DIESEL', trans: 'AUTOMATIC', cc: 2755, bhp: 201, nm: 500, seats: 7, kmpl: 10, price: 3_643_000, features: LUX },
      ] },
    ],
  },
  {
    brand: 'Honda', country: 'Japan', models: [
      { name: 'City', body: 'SEDAN', desc: 'Refined midsize sedan, also offered as a strong hybrid.', gen: ['5th Gen', 2020], length: 4583, width: 1748, height: 1489, wheelbase: 2600, boot: 506, variants: [
        { name: 'V', fuel: 'PETROL', trans: 'MANUAL', cc: 1498, bhp: 119, nm: 145, seats: 5, kmpl: 17.8, price: 1_237_000, features: TOP },
        { name: 'ZX CVT', fuel: 'PETROL', trans: 'CVT', cc: 1498, bhp: 119, nm: 145, seats: 5, kmpl: 18.4, price: 1_605_000, features: LUX },
        { name: 'e:HEV ZX', fuel: 'HYBRID', trans: 'CVT', cc: 1498, bhp: 125, nm: 253, seats: 5, kmpl: 27.13, price: 2_055_000, features: LUX },
      ] },
      { name: 'Amaze', body: 'SEDAN', desc: 'Compact sedan with a smooth CVT.', gen: ['3rd Gen', 2024], length: 3995, width: 1733, height: 1500, wheelbase: 2470, boot: 416, variants: [
        { name: 'S', fuel: 'PETROL', trans: 'MANUAL', cc: 1199, bhp: 89, nm: 110, seats: 5, kmpl: 18.65, price: 819_000, features: MID },
        { name: 'ZX CVT', fuel: 'PETROL', trans: 'CVT', cc: 1199, bhp: 89, nm: 110, seats: 5, kmpl: 19.46, price: 1_090_000, features: TOP },
      ] },
    ],
  },
  {
    brand: 'MG', country: 'United Kingdom', models: [
      { name: 'ZS EV', body: 'SUV', desc: 'Electric midsize SUV with a long range.', gen: ['2nd Gen', 2022], length: 4323, width: 1809, height: 1649, wheelbase: 2585, boot: 448, variants: [
        { name: 'Exclusive Plus', fuel: 'ELECTRIC', trans: 'AUTOMATIC', kwh: 50.3, bhp: 174, nm: 280, seats: 5, range: 461, price: 2_450_000, features: LUX },
      ] },
      { name: 'Hector', body: 'SUV', desc: 'Spacious SUV with a large touchscreen.', gen: ['2nd Gen', 2023], length: 4699, width: 1835, height: 1760, wheelbase: 2750, boot: 587, variants: [
        { name: 'Shine Pro', fuel: 'PETROL', trans: 'MANUAL', cc: 1451, bhp: 141, nm: 250, seats: 5, kmpl: 13.79, price: 1_655_000, features: TOP },
        { name: 'Sharp Pro Diesel', fuel: 'DIESEL', trans: 'MANUAL', cc: 1956, bhp: 168, nm: 350, seats: 5, kmpl: 15.58, price: 2_100_000, features: LUX },
      ] },
    ],
  },
];

export const ROLES: Array<{ key: string; name: string; privileged: boolean; description: string; permissions: string[] | '*' }> = [
  { key: 'SUPER_ADMIN', name: 'Super admin', privileged: true, description: 'Full platform access', permissions: '*' },
  { key: 'ADMIN', name: 'Administrator', privileged: true, description: 'Runs day-to-day marketplace operations', permissions: ['dashboard.read', 'users.read', 'users.write', 'dealers.read', 'dealers.verify', 'documents.review', 'listings.read', 'listings.approve', 'catalog.write', 'pricing.write', 'leads.read', 'leads.assign', 'disputes.resolve', 'payments.read', 'reviews.moderate', 'reports.moderate', 'tickets.manage', 'partners.manage', 'inspections.manage', 'campaigns.manage', 'cms.write', 'reports.read', 'audit.read', 'privacy.manage'] },
  { key: 'MODERATOR', name: 'Moderator', privileged: true, description: 'Approves listings and moderates content', permissions: ['dashboard.read', 'listings.read', 'listings.approve', 'documents.review', 'dealers.read', 'reviews.moderate', 'reports.moderate'] },
  { key: 'FINANCE', name: 'Finance', privileged: true, description: 'Payments, refunds and plans', permissions: ['dashboard.read', 'payments.read', 'payments.refund', 'plans.manage', 'dealers.read', 'disputes.resolve', 'reports.read'] },
  { key: 'SUPPORT', name: 'Support agent', privileged: true, description: 'Customer support and privacy requests', permissions: ['dashboard.read', 'users.read', 'tickets.manage', 'leads.read', 'privacy.manage', 'listings.read', 'dealers.read'] },
  { key: 'CONTENT_EDITOR', name: 'Content editor', privileged: true, description: 'Catalogue, pricing and CMS', permissions: ['dashboard.read', 'catalog.write', 'pricing.write', 'cms.write'] },
  { key: 'DEALER', name: 'Dealer staff', privileged: false, description: 'Member of at least one dealership', permissions: [] },
  { key: 'CUSTOMER', name: 'Customer', privileged: false, description: 'Default role for every account', permissions: [] },
];

export const PERMISSIONS: Array<[string, string]> = [
  ['dashboard.read', 'View the admin dashboard'], ['users.read', 'View users'], ['users.write', 'Suspend/reactivate users'], ['roles.manage', 'Manage roles and permissions'],
  ['dealers.read', 'View dealers'], ['dealers.verify', 'Verify, reject and suspend dealers'], ['documents.review', 'View and review private documents'],
  ['listings.read', 'View all listings'], ['listings.approve', 'Approve, reject and deactivate listings'], ['catalog.write', 'Manage brands, models, variants and cities'],
  ['pricing.write', 'Manage city prices and road-tax rules'], ['leads.read', 'View all leads'], ['leads.assign', 'Assign and override leads'], ['disputes.resolve', 'Resolve lead disputes'],
  ['payments.read', 'View payments and invoices'], ['payments.refund', 'Refund payments and adjust wallets'], ['plans.manage', 'Manage plans and credit packs'],
  ['reviews.moderate', 'Moderate reviews'], ['reports.moderate', 'Handle user reports'], ['tickets.manage', 'Handle support tickets'], ['partners.manage', 'Manage service partners'],
  ['inspections.manage', 'Manage inspections and reports'], ['campaigns.manage', 'Manage ad campaigns'], ['cms.write', 'Manage CMS content'], ['settings.write', 'Change marketplace configuration'],
  ['audit.read', 'View the audit log'], ['reports.read', 'View business reports and exports'], ['privacy.manage', 'Process privacy requests'],
];
