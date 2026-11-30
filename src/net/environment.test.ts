import { describe, expect, it } from "vitest";
import { configFor } from "./environment";

describe("the environment switch", () => {
  it("keeps the loopback client in development", () => {
    const config = configFor("development", "http://localhost:5191");
    expect(config.isDev).toBe(true);
    expect(config.redirectUri).toBe("http://127.0.0.1:8080");
    const id = new URL(config.clientId);
    expect(id.origin).toBe("http://localhost");
    expect(id.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:8080");
    expect(id.searchParams.get("scope")).toBe(
      "atproto repo:place.starting.appDesign repo:place.starting.pageLayout" +
        " rpc:place.starting.publishLexicons?aud=did:web:127.0.0.1%3A8080%23wizard" +
        " rpc:place.starting.deployApp?aud=did:web:127.0.0.1%3A8080%23wizard",
    );
    expect(new URL(config.compatClientId).searchParams.get("scope")).toBe("atproto transition:generic");
  });

  it("derives every value from the origin in production", () => {
    expect(configFor("production", "https://wizard.example")).toEqual({
      isDev: false,
      redirectUri: "https://wizard.example",
      clientId: "https://wizard.example/client-metadata.json",
      compatClientId: "https://wizard.example/client-metadata-compat.json",
      handleResolver: "https://bsky.social",
    });
  });
});
