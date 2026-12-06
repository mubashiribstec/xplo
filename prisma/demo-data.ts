/**
 * Keys of the demo rows created by prisma/seed.ts, shared with
 * scripts/wipe-demo-data.ts so the wipe deletes exactly what the seed made.
 *
 * Every demo account is keyed by a placeholder phone number in the
 * +92-30x-xxxxxxx pattern. These are NOT real numbers. Everything else the
 * seed creates (listings, shops, companies, jobs) belongs to one of these
 * accounts, so deleting the accounts' content and then the accounts removes
 * all demo data. Regions and plans are reference data and are never wiped.
 */

export const DEMO_ADMIN_PHONE = "+92-300-0000000";
export const DEMO_ADMIN_USERNAME = "demo-admin";

export const DEMO_PHONES = [
  DEMO_ADMIN_PHONE, // Xplosale Admin (demo admin)
  "+92-301-1111111", // Ahmed Raza — verified property agent
  "+92-302-2222222", // Sara Khan — employer, TechPakistan
  "+92-303-3333333", // Hina Malik — demo buyer
  "+92-304-4444444", // Bilal Ahmed — private seller
  "+92-305-5555555", // Usman Tariq — phone shop
  "+92-306-6666666", // Ayesha Siddiqui — clothing shop
  "+92-307-7777777", // Hamid Ali — furniture shop
  "+92-308-8888888", // Farah Qureshi — employer, Lahore Foods
] as const;

/** Pakistani cities, mirrored in prisma/reference-data.sql. */
export const PK_CITY_REGIONS = [
  { id: "pk-karachi-xps01", name: "Karachi", nameUr: "کراچی", slug: "karachi", city: "Karachi", lat: 24.8607, lng: 67.0011 },
  { id: "pk-islamabad-xps01", name: "Islamabad", nameUr: "اسلام آباد", slug: "islamabad", city: "Islamabad", lat: 33.6844, lng: 73.0479 },
  { id: "pk-rawalpindi-xps01", name: "Rawalpindi", nameUr: "راولپنڈی", slug: "rawalpindi", city: "Rawalpindi", lat: 33.5651, lng: 73.0169 },
  { id: "pk-faisalabad-xps01", name: "Faisalabad", nameUr: "فیصل آباد", slug: "faisalabad", city: "Faisalabad", lat: 31.4504, lng: 73.135 },
  { id: "pk-multan-xps01", name: "Multan", nameUr: "ملتان", slug: "multan", city: "Multan", lat: 30.1575, lng: 71.5249 },
  { id: "pk-peshawar-xps01", name: "Peshawar", nameUr: "پشاور", slug: "peshawar", city: "Peshawar", lat: 34.0151, lng: 71.5249 },
  { id: "pk-quetta-xps01", name: "Quetta", nameUr: "کوئٹہ", slug: "quetta", city: "Quetta", lat: 30.1798, lng: 66.975 },
  { id: "pk-sialkot-xps01", name: "Sialkot", nameUr: "سیالکوٹ", slug: "sialkot", city: "Sialkot", lat: 32.4945, lng: 74.5229 },
  { id: "pk-gujranwala-xps01", name: "Gujranwala", nameUr: "گوجرانوالہ", slug: "gujranwala", city: "Gujranwala", lat: 32.1877, lng: 74.1945 },
  { id: "pk-hyderabad-xps01", name: "Hyderabad", nameUr: "حیدرآباد", slug: "hyderabad", city: "Hyderabad", lat: 25.396, lng: 68.3578 },
] as const;
