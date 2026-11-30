import { describe, expect, it, vi } from "vitest";
import type { FetchFn } from "./fetch";
import { InlayComponents, KNOWN_INLAY_AUTHORS, parseInlayComponentRecord, type InlayAuthor } from "./inlay-components";

const DANABRA: InlayAuthor = { handle: "danabra.mov", did: "did:plc:fpruhuo22xkm5o7ttr2ktxdo" };
const DANSSHADOW: InlayAuthor = { handle: "dansshadow.bsky.social", did: "did:plc:rm4mmytequowusm6smpw53ez" };
const DANABRA_PDS = "https://pds.danabra.example";
const DANSSHADOW_PDS = "https://pds.dansshadow.example";

function plcResponse(pds: string) {
  return new Response(
    JSON.stringify({ service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: pds }] }),
  );
}

function listRecordsResponse(records: Array<{ uri: string; value: Record<string, unknown> }>, cursor?: string) {
  return new Response(
    JSON.stringify({ records: records.map((r) => ({ cid: "bafy", ...r })), ...(cursor ? { cursor } : {}) }),
  );
}

/** A stand-in network: the first route whose test matches the URL answers it. */
function routed(routes: Array<{ match: (url: string) => boolean; respond: () => Response }>) {
  return vi.fn<FetchFn>((url) => {
    const route = routes.find((r) => r.match(url));
    return route ? Promise.resolve(route.respond()) : Promise.reject(new Error(`no stand-in for ${url}`));
  });
}

const templateRecord = {
  uri: `at://${DANABRA.did}/at.inlay.component/app.bsky.actor.profile`,
  value: {
    $type: "at.inlay.component",
    description: "Profile header",
    body: { $type: "at.inlay.component#bodyTemplate", node: { $type: "at.inlay.element", type: "org.atsui.Stack" } },
    view: {
      $type: "at.inlay.component#view",
      prop: "profile",
      accepts: [{ $type: "at.inlay.component#viewRecord", collection: "app.bsky.actor.profile", rkey: "self" }],
    },
  },
};

const externalRecord = {
  uri: `at://${DANSSHADOW.did}/at.inlay.component/app.bsky.feed.post`,
  value: {
    $type: "at.inlay.component",
    description: "External post renderer",
    body: { $type: "at.inlay.component#bodyExternal", did: "did:web:example.com" },
    view: {
      $type: "at.inlay.component#view",
      prop: "post",
      accepts: [{ $type: "at.inlay.component#viewRecord", collection: "app.bsky.feed.post" }],
    },
  },
};

const primitiveViewRecord = {
  uri: `at://${DANABRA.did}/at.inlay.component/org.atsui.Text`,
  value: {
    $type: "at.inlay.component",
    body: { $type: "at.inlay.component#bodyTemplate", node: { $type: "at.inlay.element", type: "org.atsui.Text" } },
    view: {
      $type: "at.inlay.component#view",
      prop: "value",
      accepts: [{ $type: "at.inlay.component#viewPrimitive", type: "string" }],
    },
  },
};

describe("parseInlayComponentRecord", () => {
  it("takes the NSID from the record key", () => {
    const parsed = parseInlayComponentRecord(templateRecord, DANABRA);
    expect(parsed?.nsid).toBe("app.bsky.actor.profile");
    expect(parsed?.uri).toBe(templateRecord.uri);
  });

  it("tells template, external and primitive bodies apart", () => {
    const primitive = parseInlayComponentRecord(
      { uri: `at://${DANABRA.did}/at.inlay.component/org.atsui.Stack`, value: { $type: "at.inlay.component" } },
      DANABRA,
    );
    expect(parseInlayComponentRecord(templateRecord, DANABRA)?.bodyType).toBe("template");
    expect(parseInlayComponentRecord(externalRecord, DANSSHADOW)?.bodyType).toBe("external");
    expect(primitive?.bodyType).toBe("primitive");
  });

  it("collects accepted record collections", () => {
    const parsed = parseInlayComponentRecord(templateRecord, DANABRA);
    expect(parsed?.acceptsCollections).toEqual(["app.bsky.actor.profile"]);
    expect(parsed?.acceptsPrimitives).toEqual([]);
    expect(parsed?.viewProp).toBe("profile");
  });

  it("collects accepted primitive types", () => {
    const parsed = parseInlayComponentRecord(primitiveViewRecord, DANABRA);
    expect(parsed?.acceptsPrimitives).toEqual(["string"]);
    expect(parsed?.acceptsCollections).toEqual([]);
  });

  it("keeps the description, the author and the raw value", () => {
    const parsed = parseInlayComponentRecord(templateRecord, DANABRA);
    expect(parsed?.description).toBe("Profile header");
    expect(parsed?.author).toEqual(DANABRA);
    expect(parsed?.raw).toBe(templateRecord.value);
  });

  it("gives null for a record with no value", () => {
    expect(parseInlayComponentRecord({ uri: "at://did:plc:x/at.inlay.component/foo", value: null }, DANABRA)).toBeNull();
  });

  it("gives null for a malformed AT-URI", () => {
    expect(parseInlayComponentRecord({ uri: "not-an-at-uri", value: { $type: "at.inlay.component" } }, DANABRA)).toBeNull();
  });
});

describe("InlayComponents.serverOf", () => {
  it("reads the server from the DID document", async () => {
    const lookup = new InlayComponents(routed([{ match: () => true, respond: () => plcResponse(DANABRA_PDS) }]));
    expect(await lookup.serverOf(DANABRA.did)).toBe(DANABRA_PDS);
  });

  it("asks once per DID", async () => {
    const fetchFn = routed([{ match: () => true, respond: () => plcResponse(DANABRA_PDS) }]);
    const lookup = new InlayComponents(fetchFn);
    await lookup.serverOf(DANABRA.did);
    await lookup.serverOf(DANABRA.did);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("strips a trailing slash", async () => {
    const lookup = new InlayComponents(routed([{ match: () => true, respond: () => plcResponse(`${DANABRA_PDS}/`) }]));
    expect(await lookup.serverOf(DANABRA.did)).toBe(DANABRA_PDS);
  });

  it("throws when the document has no #atproto_pds service", async () => {
    const lookup = new InlayComponents(routed([{ match: () => true, respond: () => new Response(JSON.stringify({ service: [] })) }]));
    await expect(lookup.serverOf(DANABRA.did)).rejects.toThrow(/no #atproto_pds/);
  });

  it("throws on an error status", async () => {
    const lookup = new InlayComponents(routed([{ match: () => true, respond: () => new Response("not found", { status: 404 }) }]));
    await expect(lookup.serverOf(DANABRA.did)).rejects.toThrow(/404/);
  });
});

describe("InlayComponents.list", () => {
  const plcFor = (author: InlayAuthor) => (u: string) => u.includes(`plc.directory/${encodeURIComponent(author.did)}`);

  it("reads every known author's records and drops external bodies", async () => {
    const lookup = new InlayComponents(
      routed([
        { match: plcFor(DANABRA), respond: () => plcResponse(DANABRA_PDS) },
        { match: plcFor(DANSSHADOW), respond: () => plcResponse(DANSSHADOW_PDS) },
        { match: (u) => u.startsWith(DANABRA_PDS), respond: () => listRecordsResponse([templateRecord, primitiveViewRecord]) },
        { match: (u) => u.startsWith(DANSSHADOW_PDS), respond: () => listRecordsResponse([externalRecord]) },
      ]),
    );
    const result = await lookup.list();
    expect(result.failures).toEqual([]);
    expect(result.components.map((c) => c.nsid).sort()).toEqual(["app.bsky.actor.profile", "org.atsui.Text"]);
  });

  it("carries on when one author fails, and reports the failure", async () => {
    const lookup = new InlayComponents(
      routed([
        { match: plcFor(DANABRA), respond: () => plcResponse(DANABRA_PDS) },
        { match: plcFor(DANSSHADOW), respond: () => new Response("boom", { status: 500 }) },
        { match: (u) => u.startsWith(DANABRA_PDS), respond: () => listRecordsResponse([templateRecord]) },
      ]),
    );
    const result = await lookup.list();
    expect(result.components.map((c) => c.nsid)).toEqual(["app.bsky.actor.profile"]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.author).toEqual(DANSSHADOW);
    expect(result.failures[0]?.error).toMatch(/500/);
  });

  it("follows the listing's cursor", async () => {
    let calls = 0;
    const lookup = new InlayComponents(
      routed([
        { match: (u) => u.includes("plc.directory"), respond: () => plcResponse(DANABRA_PDS) },
        {
          match: (u) => u.startsWith(DANABRA_PDS),
          respond: () => {
            calls += 1;
            return calls === 1 ? listRecordsResponse([templateRecord], "cursor-1") : listRecordsResponse([primitiveViewRecord]);
          },
        },
      ]),
      [DANABRA],
    );
    const result = await lookup.list();
    expect(result.components.map((c) => c.nsid).sort()).toEqual(["app.bsky.actor.profile", "org.atsui.Text"]);
  });

  it("keeps the first result", async () => {
    const fetchFn = routed([
      { match: (u) => u.includes("plc.directory"), respond: () => plcResponse(DANABRA_PDS) },
      { match: () => true, respond: () => listRecordsResponse([]) },
    ]);
    const lookup = new InlayComponents(fetchFn);
    await lookup.list();
    const callsAfterFirst = fetchFn.mock.calls.length;
    await lookup.list();
    expect(fetchFn.mock.calls.length).toBe(callsAfterFirst);
  });
});

describe("KNOWN_INLAY_AUTHORS", () => {
  it("lists danabra.mov and dansshadow.bsky.social", () => {
    const handles = KNOWN_INLAY_AUTHORS.map((a) => a.handle);
    expect(handles).toContain("danabra.mov");
    expect(handles).toContain("dansshadow.bsky.social");
  });
});
