import index from "../index.html";

Bun.serve({
  port: Number(Bun.env.PORT ?? 3000),
  development: true,
  routes: {
    "/": index,
  },
});

console.log(`Curvewalker is running at http://localhost:${Bun.env.PORT ?? 3000}`);
