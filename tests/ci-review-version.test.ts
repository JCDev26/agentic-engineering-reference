import { describe, expect, it } from "vitest";
import { createCiReviewFixture } from "../src/scenarios/ci-review-fixtures.js";
import { createReviewContext, createReviewContextV2, currentContext, currentEvidence, type ReviewContext } from "../src/scenarios/ci-review-context.js";
import { createVerificationBoundary, verificationActions, runCiReview, replayCiReview, type ReviewPacket } from "../src/scenarios/ci-review.js";

describe("Explicit context version compatibility", () => {
  it("does not silently treat a marker-bearing context as the old unversioned digest", () => {
    const fixture = createCiReviewFixture();
    const mixed = { ...fixture.input.context, digestVersion: 2 } as ReviewContext;
    expect(currentContext(mixed)).toBe(false);
    expect(() => createReviewContext(mixed)).toThrow("V1 context must be unversioned.");
    const inherited = Object.assign(Object.create({ digestVersion: 2 }), fixture.input.context) as ReviewContext;
    expect(currentContext(inherited)).toBe(false);
    expect(fixture.boundary.verify("unit", mixed).disposition).toBe("blocked");
    expect(fixture.calls).toEqual([]);
  });

  it("does not treat evidence with a different explicit version as current v1 evidence", () => {
    const fixture = createCiReviewFixture();
    const evidence = fixture.input.prerequisites[0]!.evidence[0]!;
    expect(currentEvidence({ ...evidence, metadata: { ...evidence.metadata, digestVersion: 2 } }, fixture.input.context)).toBe(false);
  });

  it("does not elevate an unknown envelope version even if the embedded v1 digest matches", () => {
    const fixture = createCiReviewFixture();
    const recorded = runCiReview(fixture.input, fixture.boundary);
    const unknown = { ...recorded, schemaVersion: 3 } as unknown as ReviewPacket;
    expect(replayCiReview(unknown, recorded.context)).toMatchObject({ applicability: "historical", technical: "inconclusive" });
  });
});


describe("Opt-in v2 context and native verification", () => {
  it("uses canonical byte order rather than the locale comparator for v2 only", () => {
    const { digest: _digest, ...input } = createCiReviewFixture().input.context;
    const base = { ...input, files: [...input.files, { path: "src/Index.ts", content: "x" }, { path: "src/ice.ts", content: "y" }] };
    const compare = String.prototype.localeCompare;
    let en: ReviewContext, tr: ReviewContext;
    try {
      String.prototype.localeCompare = function(other: string) { return compare.call(this, other, "en-US"); };
      en = createReviewContextV2(base);
      String.prototype.localeCompare = function(other: string) { return compare.call(this, other, "tr-TR"); };
      tr = createReviewContextV2({ ...base, files: [...base.files].reverse(), prompts: [...base.prompts].reverse() });
      String.prototype.localeCompare = () => { throw new Error("Locale-dependent ordering"); };
      expect(currentContext(en)).toBe(true);
      expect(createReviewContextV2(base)).toEqual(en);
    } finally { String.prototype.localeCompare = compare; }
    expect(en!).toEqual(tr!);
    expect(en!.files.slice(-2).map(f => f.path)).toEqual(["src/Index.ts", "src/ice.ts"]);
    expect(en!.digest).not.toBe(createReviewContext(base).digest);
  });

  it("keeps exact v2 packet budget and rejects unknown or ambiguous fields and paths", () => {
    const { digest: _digest, ...input } = createCiReviewFixture().input.context;
    const initial = createReviewContextV2(input);
    input.files[0]!.content += "x".repeat(input.limits.maxPacketBytes - Buffer.byteLength(JSON.stringify(initial), "utf8"));
    const exact = createReviewContextV2(input);
    expect(Buffer.byteLength(JSON.stringify(exact), "utf8")).toBe(input.limits.maxPacketBytes);
    expect(currentContext(exact)).toBe(true);
    input.files[0]!.content += "x";
    expect(() => createReviewContextV2(input)).toThrow(/packet budget/);
    const { digest: _previous, ...fresh } = createCiReviewFixture().input.context;
    expect(() => createReviewContextV2({ ...fresh, files: [fresh.files[0]!, fresh.files[0]!] })).toThrow();
    expect(() => createReviewContextV2({ ...fresh, files: [{ path: "../escape", content: "x" }] })).toThrow();
    expect(currentContext({ ...createReviewContextV2(fresh), digestVersion: 3 } as unknown as ReviewContext)).toBe(false);
    expect(currentContext({ ...createReviewContextV2(fresh), extra: true } as ReviewContext)).toBe(false);
  });

  it("keeps default v1 packets and grants unversioned while an explicit v2 fixture binds every judgment", () => {
    const old = createCiReviewFixture();
    const oldPacket = runCiReview(old.input, old.boundary);
    expect(oldPacket.schemaVersion).toBe(1);
    expect(oldPacket.context).not.toHaveProperty("digestVersion");
    expect(oldPacket.evaluation.evidence.find(e => e.type === "test-result")?.metadata).not.toHaveProperty("digestVersion");
    const fresh = createCiReviewFixture({ digestVersion: 2 });
    const packet = runCiReview(fresh.input, fresh.boundary);
    expect(packet.schemaVersion).toBe(2);
    expect(packet.context.digestVersion).toBe(2);
    expect(packet.outcome.status).toBe("completed");
    expect(packet.report.technical).toBe("passed");
    expect(packet.report.ownerApproval).toBe("pending");
    expect(fresh.calls).toEqual(["unit", "typecheck"]);
    expect(packet.attempts.every(a => a.native?.execution?.evidence?.every(e => e.metadata?.digestVersion === 2))).toBe(true);
    expect(packet.evaluation.evidence.every(e => e.metadata?.digestVersion === 2)).toBe(true);
    expect(packet.specialists.every(s => s.digestVersion === 2)).toBe(true);
    expect(replayCiReview(oldPacket, oldPacket.context)).toMatchObject({ applicability: "current", technical: "passed" });
    expect(replayCiReview(packet, packet.context)).toMatchObject({ applicability: "current", technical: "passed" });
    expect(replayCiReview(oldPacket, packet.context)).toMatchObject({ applicability: "historical", technical: "inconclusive" });
    expect(replayCiReview(packet, oldPacket.context)).toMatchObject({ applicability: "historical", technical: "inconclusive" });
    expect(replayCiReview({ ...packet, schemaVersion: 1 }, packet.context)).toMatchObject({ applicability: "historical", technical: "inconclusive" });
  });

  it("denies a missing or mixed grant version despite the matching digest", () => {
    const fresh = createCiReviewFixture({ digestVersion: 2 });
    const noVersion = createVerificationBoundary(fresh.input.context, { packetDigest: fresh.input.context.digest, actions: verificationActions },
      fresh.executor, () => ({ ...fresh.control }));
    expect(noVersion.verify("unit", fresh.input.context).disposition).toBe("blocked");
    expect(fresh.calls).toEqual([]);
    const old = createCiReviewFixture();
    const wrongVersion = createVerificationBoundary(old.input.context, { packetDigest: old.input.context.digest, digestVersion: 2, actions: verificationActions },
      old.executor, () => ({ ...old.control }));
    expect(wrongVersion.verify("unit", old.input.context).disposition).toBe("blocked");
    expect(old.calls).toEqual([]);
  });

  it("blocks unversioned prerequisites, contributors and direct native judgments in v2", () => {
    const prerequisite = createCiReviewFixture({ digestVersion: 2 });
    delete prerequisite.input.prerequisites[0]!.evidence[0]!.metadata!.digestVersion;
    expect(runCiReview(prerequisite.input, prerequisite.boundary).session.status).toBe("blocked");
    expect(prerequisite.calls).toEqual([]);
    const specialist = createCiReviewFixture({ digestVersion: 2 });
    delete specialist.input.specialists[0]!.digestVersion;
    expect(runCiReview(specialist.input, specialist.boundary).session.status).toBe("blocked");
    expect(specialist.calls).toEqual([]);
    const verifier = createCiReviewFixture({ digestVersion: 2 });
    const execute = verifier.executor.execute;
    verifier.executor.execute = request => {
      const result = execute(request);
      delete result.evidence?.[0]?.metadata?.digestVersion;
      return result;
    };
    const incomplete = runCiReview(verifier.input, verifier.boundary);
    expect(incomplete.outcome.status).not.toBe("completed");
    expect(incomplete.report.technical).toBe("inconclusive");
    expect(verifier.calls).toEqual(["unit"]);
  });
});

it("retains a fixed v2 byte-order digest vector independent of fixture file line endings", () => {
  const fixture = createCiReviewFixture();
  const golden = createReviewContextV2({ taskId: "golden", owner: "owner", objective: "review",
    source: { repository: "owner/repo", commit: "a".repeat(40), runId: "run", attempt: 1 },
    files: [{ path: "src/ice.ts", content: "i" }, { path: "src/Index.ts", content: "I" }],
    prompts: [{ path: "prompt.md", content: "p" }], limits: { ...fixture.input.context.limits,
      maxFiles: 12, maxPacketBytes: 24576, maxSpecialists: 2, maxHandoffBytes: 8192, maxFindingsPerSpecialist: 8,
      maxSessionMs: 120000, maxSpecialistMs: 45000, maxActionMs: 20000, maxVerificationAttempts: 2 } });
  expect(golden.digest).toBe("7672977aec8bff54943269c668097003b5b49bc3ad4f68ab82e91a6a2eacb60f");
});
