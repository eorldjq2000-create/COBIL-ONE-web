import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, beforeAll, afterAll, beforeEach, expect } from "vitest";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const [fHost, fPort] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");
  const [sHost, sPort] = (process.env.FIREBASE_STORAGE_EMULATOR_HOST || "127.0.0.1:9199").split(":");

  testEnv = await initializeTestEnvironment({
    projectId: "demo-cobil-storage",
    firestore: {
      rules: readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8"),
      host: fHost || "127.0.0.1",
      port: Number(fPort || 8080),
    },
    storage: {
      rules: readFileSync(resolve(process.cwd(), "storage.rules"), "utf8"),
      host: sHost || "127.0.0.1",
      port: Number(sPort || 9199),
    },
  });
});

afterAll(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
    await testEnv.clearStorage();
  }
});

const smallImg = Buffer.from("mock-1kb-image-binary-data");
const put = (ctx: any, path: string, data: any = smallImg, ct = "image/webp") =>
  ctx.storage().ref(path).put(data, { contentType: ct });
const get = (ctx: any, path: string) => ctx.storage().ref(path).getDownloadURL();
const del = (ctx: any, path: string) => ctx.storage().ref(path).delete();

const assertWriteZero = async (path: string) => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await expect(ctx.storage().ref(path).getMetadata()).rejects.toThrow();
  });
};

const assertFailsAndWriteZero = async (pr: Promise<any>, path: string) => {
  await assertFails(pr);
  await assertWriteZero(path);
};

describe("Storage Rules: offline_uploads Security Contract", () => {
  it("정상: 클레임 company_code=COMP-A 인 u1 업로드/읽기 허용", async () => {
    const u1 = testEnv.authenticatedContext("u1", { company_code: "COMP-A" });
    const p = "offline_uploads/COMP-A/u1/act1_photo.webp";
    await assertSucceeds(put(u1, p));
    await assertSucceeds(get(u1, p));
  });

  it("경계: 10MB-1 허용, 정확히 10MB 거부, 10MB+1 거부", async () => {
    const u1 = testEnv.authenticatedContext("u1", { company_code: "COMP-A" });
    const pUnder = "offline_uploads/COMP-A/u1/under.webp";
    const pExact = "offline_uploads/COMP-A/u1/exact.webp";
    const pOver = "offline_uploads/COMP-A/u1/over.webp";

    await assertSucceeds(put(u1, pUnder, Buffer.alloc(10 * 1024 * 1024 - 1)));
    await assertFailsAndWriteZero(put(u1, pExact, Buffer.alloc(10 * 1024 * 1024)), pExact);
    await assertFailsAndWriteZero(put(u1, pOver, Buffer.alloc(10 * 1024 * 1024 + 1)), pOver);
  });

  it("거부: 타 uid/타 회사/비로그인/비이미지/덮어쓰기/삭제/서버증빙경로", async () => {
    const u1 = testEnv.authenticatedContext("u1", { company_code: "COMP-A" });
    const unauth = testEnv.unauthenticatedContext();

    // 다른 uid 경로
    const pOtherUid = "offline_uploads/COMP-A/u2/act1_photo.webp";
    await assertFailsAndWriteZero(put(u1, pOtherUid), pOtherUid);
    await assertFails(get(u1, pOtherUid));

    // 다른 회사 경로
    const pOtherComp = "offline_uploads/COMP-B/u1/act1_photo.webp";
    await assertFailsAndWriteZero(put(u1, pOtherComp), pOtherComp);

    // 비로그인
    const pUnauth = "offline_uploads/COMP-A/u1/unauth.webp";
    await assertFailsAndWriteZero(put(unauth, pUnauth), pUnauth);

    // text/html, application/pdf 콘텐츠 유형 거부
    const pHtml = "offline_uploads/COMP-A/u1/doc.html";
    const pPdf = "offline_uploads/COMP-A/u1/doc.pdf";
    await assertFailsAndWriteZero(put(u1, pHtml, smallImg, "text/html"), pHtml);
    await assertFailsAndWriteZero(put(u1, pPdf, smallImg, "application/pdf"), pPdf);

    // 같은 경로 덮어쓰기(create만 허용, update 없음) 및 삭제 거부
    const pOverwrite = "offline_uploads/COMP-A/u1/overwrite.webp";
    await assertSucceeds(put(u1, pOverwrite));
    await assertFails(put(u1, pOverwrite, Buffer.from("second-data")));
    await assertFails(del(u1, pOverwrite));

    // 서버 증빙 경로 클라이언트 읽기·쓰기 전면 차단
    const pProof = "companies/COMP-A/delivery-proofs/s1/p1/x.jpg";
    await assertFailsAndWriteZero(put(u1, pProof, smallImg, "image/jpeg"), pProof);
    await assertFails(get(u1, pProof));
  });

  it("Firestore Users 문서 fallback 및 OR 판정", async () => {
    // 클레임 없음 + Users/u1.company_code=COMP-A -> 허용
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().collection("Users").doc("u1_db").set({ company_code: "COMP-A" });
      await ctx.firestore().collection("Users").doc("u_diff").set({ company_code: "COMP-OTHER" });
      await ctx.firestore().collection("Users").doc("u_or").set({ company_code: "COMP-A" });
    });

    const u1Db = testEnv.authenticatedContext("u1_db");
    await assertSucceeds(put(u1Db, "offline_uploads/COMP-A/u1_db/f.webp"));

    // 클레임 없음 + Users 문서 없음 -> 거부
    const uNoDoc = testEnv.authenticatedContext("u_no_doc");
    const pNoDoc = "offline_uploads/COMP-A/u_no_doc/f.webp";
    await assertFailsAndWriteZero(put(uNoDoc, pNoDoc), pNoDoc);

    // 클레임 없음 + Users 의 company_code 다름 -> 거부
    const uDiff = testEnv.authenticatedContext("u_diff");
    const pDiff = "offline_uploads/COMP-A/u_diff/f.webp";
    await assertFailsAndWriteZero(put(uDiff, pDiff), pDiff);

    // 클레임 COMP-B + Users COMP-A (둘이 다름) -> COMP-A 허용(OR 식), COMP-C 거부
    const uOr = testEnv.authenticatedContext("u_or", { company_code: "COMP-B" });
    await assertSucceeds(put(uOr, "offline_uploads/COMP-A/u_or/f.webp"));
    const pOrC = "offline_uploads/COMP-C/u_or/f.webp";
    await assertFailsAndWriteZero(put(uOr, pOrC), pOrC);
  });

  it("변형 입력: 깊은 경로/대소문자/uid접두어 거부 및 한글·공백 허용", async () => {
    const u1 = testEnv.authenticatedContext("u1", { company_code: "COMP-A" });

    // 깊은 경로 ({file}은 단일 세그먼트) 거부
    const pDeep = "offline_uploads/COMP-A/u1/sub/dir/f.webp";
    await assertFailsAndWriteZero(put(u1, pDeep), pDeep);

    // 대소문자 다른 회사코드 거부
    const pCase = "offline_uploads/comp-a/u1/f.webp";
    await assertFailsAndWriteZero(put(u1, pCase), pCase);

    // uid 접두어만 같은 u10 거부
    const pPrefix = "offline_uploads/COMP-A/u10/f.webp";
    await assertFailsAndWriteZero(put(u1, pPrefix), pPrefix);

    // 파일명에 한글, 공백, .. 허용 (단일 세그먼트)
    const pKorean = "offline_uploads/COMP-A/u1/act1_사진.webp";
    const pSpecial = "offline_uploads/COMP-A/u1/.. act1 .. webp";
    await assertSucceeds(put(u1, pKorean));
    await assertSucceeds(put(u1, pSpecial));
  });
});
