import { ensureSharedGuardServer, type ServerOptions } from "./server/index.ts";

let active: Promise<Awaited<ReturnType<typeof ensureSharedGuardServer>>> | undefined;

const plugin = {
  id: "agent-auto-guard",
  async server(_ctx: unknown, options: ServerOptions = {}) {
    active ??= ensureSharedGuardServer(options).catch((err) => {
      active = undefined;
      throw err;
    });
    await active;
    return {};
  },
};

export default plugin;
