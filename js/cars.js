// The cars on Home: which ones there are and which one shows today. No DOM in here.
"use strict";

(function (root) {
  // Goes at the end of every car picture's address. It only changes when a picture does, so an update to the app
  // doesn't make everyone download the cars again. tests/cars.test.js says what it should be.
  const VERSION = "?c=1a95475658";

  // Every picture is 2080x972 and fades to pure black at its edges, so any of them fits the scene.
  const CARS = [
    { id: "cybertruck", name: "Tesla Cybertruck", src: "cars/cybertruck.webp" },
    { id: "aventador", name: "Lamborghini Aventador", src: "cars/aventador.webp" },
    { id: "gt3rs", name: "Porsche 911 GT3 RS", src: "cars/gt3rs.webp" },
    { id: "cullinan", name: "Rolls-Royce Cullinan", src: "cars/cullinan.webp" },
    { id: "720s", name: "McLaren 720S", src: "cars/720s.webp" },
    { id: "gwagon", name: "Mercedes G-Wagon", src: "cars/gwagon.webp" },
    { id: "laferrari", name: "Ferrari LaFerrari", src: "cars/laferrari.webp" },
    { id: "corvette", name: "Chevrolet Corvette C8", src: "cars/corvette.webp" },
    { id: "jesko", name: "Koenigsegg Jesko", src: "cars/jesko.webp" },
    { id: "chiron", name: "Bugatti Chiron", src: "cars/chiron.webp" },
    { id: "utopia", name: "Pagani Utopia", src: "cars/utopia.webp" },
    { id: "urus", name: "Lamborghini Urus", src: "cars/urus.webp" },
    { id: "m4", name: "BMW M4", src: "cars/m4.webp" },
    { id: "revuelto", name: "Lamborghini Revuelto", src: "cars/revuelto.webp" },
    { id: "r8", name: "Audi R8", src: "cars/r8.webp" },
    { id: "amggt", name: "Mercedes-AMG GT", src: "cars/amggt.webp" },
    { id: "c63", name: "Mercedes-AMG C63", src: "cars/c63.webp" },
    { id: "gt500", name: "Ford Mustang Shelby GT500", src: "cars/gt500.webp" },
  ];
  // A map of where each picture is bright, so text that crosses it can switch to a darker shade.
  for (const c of CARS) {
    c.ink = `cars/ink/${c.id}.webp`;
    // Light mode has its own see-through pictures, and a map of where they are dark.
    c.light = { src: `cars/light/${c.id}.webp`, ink: `cars/light/ink/${c.id}.webp` };
  }
  const byId = new Map(CARS.map((c) => [c.id, c]));
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]; // same order as Date.getDay()
  const DEFAULT_WEEK = ["cullinan", "cybertruck", "aventador", "gt3rs", "720s", "laferrari", "gwagon"];

  // Seven car ids, Sunday first. A day that was never picked, or whose car is gone, gets its default.
  const week = (settings) => DEFAULT_WEEK.map((id, day) => (byId.has(settings?.carWeek?.[day]) ? settings.carWeek[day] : id));
  // `carAlways` is one car for every day. Without it, the car goes by the day of the week.
  const forDate = (settings, date) => byId.get(settings?.carAlways) || byId.get(week(settings)[date.getDay()]);

  const Cars = { VERSION, CARS, DAYS, DEFAULT_WEEK, week, forDate };
  if (typeof module !== "undefined" && module.exports) module.exports = Cars;
  else root.Cars = Cars;
})(typeof window !== "undefined" ? window : globalThis);
