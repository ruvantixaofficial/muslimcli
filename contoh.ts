import { prayerTimes } from "./prayer.ts";

const { place, time_zone, times } = await prayerTimes({ city: "Bandung", days: 3 });
console.log(`\n${place.name} (${time_zone}) - ${times.length} hari`);
for (const t of times) {
  console.log(`  ${t.date_islamic}  fajr ${t.fajr}  maghrib ${t.maghrib}`);
}

const rumah = await prayerTimes({ lat: -6.2088, lng: 106.8456, label: "Rumah", days: 1 });
console.log(`\n${rumah.place.name}: fajr ${rumah.times[0].fajr}, dzuhur ${rumah.times[0].dhuhr}`);
