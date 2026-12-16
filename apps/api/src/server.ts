import { env } from "./config/env";
import { createApp } from "./app";

const app = createApp();

app.listen(env.PORT, () => {
  console.log(`SGEI API rodando em http://localhost:${env.PORT}`);
});
