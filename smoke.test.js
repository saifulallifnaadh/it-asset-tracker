const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium, expect } = require("@playwright/test");
const {
  initializeTestEnvironment,
  assertFails,
} = require("@firebase/rules-unit-testing");
const {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  collection,
  query,
  where,
} = require("firebase/firestore");
const projectId = "demo-tracker";
test("empty inventory, permissions and lifecycle", async (t) => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
  const env = await initializeTestEnvironment({ projectId });
  t.after(() => env.cleanup());
  await env.clearFirestore();
  const email = "admin" + Date.now() + "@example.org";
  const account = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: "demo-pass",
        returnSecureToken: true,
      }),
    },
  );
  const { localId } = await account.json();
  assert.ok(localId);
  const stranger = env.authenticatedContext("stranger").firestore();
  const list = (db) =>
    getDocs(query(collection(db, "assets"), where("archived_at", "==", null)));
  await assertFails(list(env.unauthenticatedContext().firestore()));
  await assertFails(list(stranger));
  await assertFails(
    setDoc(doc(stranger, "users", "stranger"), { role: "Admin", active: true }),
  );
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [id, role] of [
      [localId, "Admin"],
      ["staff", "IT_Staff"],
    ])
      await setDoc(doc(db, "users", id), { role, active: true });
  });
  const out = fs.mkdtempSync(
    require("path").join(require("os").tmpdir(), "tracker-test-"),
  );
  require("./build")(out, true);
  const server = require("http")
    .createServer((req, res) => {
      const file = {
        "/": "index.html",
        "/js/dashboard.js": "js/dashboard.js",
        "/css/style.css": "css/style.css",
      }[new URL(req.url, "http://localhost").pathname];
      if (!file) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader(
        "Content-Type",
        file.endsWith(".js")
          ? "application/javascript"
          : file.endsWith(".css")
            ? "text/css"
            : "text/html",
      );
      res.end(fs.readFileSync(out + "/" + file));
    })
    .listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({
    channel: process.env.TEST_BROWSER || "msedge",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1380, height: 860 },
  });
  page.setDefaultTimeout(10000);
  page.on("pageerror", (err) => console.error(err));
  const preview = async (name) => {
    if (!process.env.PREVIEW) return;
    await page.evaluate(() =>
      Promise.allSettled(
        document
          .getAnimations()
          .filter((a) => a.effect.getTiming().iterations !== Infinity)
          .map((a) => a.finished),
      ),
    );
    await page.screenshot({
      path: process.env.PREVIEW + "/" + name + ".png",
      fullPage: true,
    });
  };
  await page.goto(url);
  await expect(page.locator("#login")).toBeVisible();
  for (const [selector, attr] of [
    ["link[rel=stylesheet]", "href"],
    ["script[src]", "src"],
  ]) {
    await expect(page.locator(selector)).toHaveAttribute(
      attr,
      /\?v=[a-f0-9]{16}$/,
    );
  }
  await preview("login");
  await expect(page.locator("body")).toHaveCSS("color", "rgb(204, 208, 207)");

  const submit = page.locator('#login [type="submit"]');
  const checkLogin = async (width, height) => {
    await page.setViewportSize({ width, height });
    const intro = await page.locator(".intro").boundingBox();
    const form = await page.locator("#login").boundingBox();
    if (width > 860) {
      assert.ok(intro.width / width >= 0.55 && intro.width / width <= 0.6);
      assert.ok(form.x > intro.width);
    } else {
      assert.ok(form.y >= intro.height);
      assert.ok(Math.abs(form.x + form.width / 2 - width / 2) < 1);
    }
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await expect(submit).toBeInViewport();
  };
  await checkLogin(1380, 860);
  await checkLogin(820, 1000);
  await preview("login-tablet");
  await checkLogin(390, 844);
  await preview("login-mobile");
  await checkLogin(320, 680);
  await checkLogin(1380, 860);
  await page.fill("[name=email]", email);
  await page.fill("#password", "incorrect");
  await page.click("#reveal");
  await expect(page.locator("#password")).toHaveAttribute("type", "text");
  await page.click("#reveal");
  await expect(page.locator("#password")).toHaveAttribute("type", "password");
  await submit.click();
  await expect(page.locator("#login [role=alert]")).toContainText(
    "Sign-in failed",
  );
  await expect(submit).toBeEnabled();
  await preview("login-error");
  await page.fill("#password", "demo-pass");
  await expect(page.locator("#login [role=alert]")).toBeEmpty();
  await submit.click();
  await expect(page.locator("#heading")).toContainText("inventory is empty");
  await expect(page.locator(".topbar")).toHaveCSS("display", "flex");
  await expect(page.locator("#overview")).toBeHidden();
  await expect(page.locator(".charts")).toBeHidden();
  await preview("empty");
  await page.setViewportSize({ width: 390, height: 844 });
  await preview("empty-mobile");
  await page.setViewportSize({ width: 1380, height: 860 });
  await page.click("#add");
  await preview("editor");
  await page.fill("[name=asset_number]", "IT-001");
  await page.fill("[name=user_owned]", "Sample owner");
  const status = page.locator("#editor [name=status]");
  const activeOption = status.locator('option[value="Active"]');
  await page.fill("[name=expiry_date]", "2020-04-01");
  await expect(status).toHaveValue("Expired");
  await expect(activeOption).toBeDisabled();
  await expect(page.locator("#expiry-hint")).toBeVisible();
  await page.click("#editor .primary");
  await expect(page.locator("tbody")).toContainText("IT-001");
  await expect(page.locator("#toast")).toHaveText("Asset added");
  await page.click('#metrics a[href="#expired"]');
  await expect(page.locator("nav [aria-current]")).toHaveText("Expired");
  await expect(page.locator("#heading")).toHaveText("Expired");
  const staff = env.authenticatedContext("staff").firestore();
  const asset = (await list(staff)).docs[0].ref;
  await assertFails(updateDoc(asset, { status: "Active" }));
  await page.click("td button");
  await expect(activeOption).toBeDisabled();
  await expect(status).toHaveValue("Expired");
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
  });
  await page.fill("[name=expiry_date]", today);
  await expect(activeOption).toBeEnabled();
  await expect(page.locator("#expiry-hint")).toBeHidden();
  await status.selectOption("Active");
  await page.click("#editor .primary");
  await expect(page.locator("tbody")).toBeEmpty();
  await expect(page.locator("#toast")).toHaveText("Asset updated");
  await expect(page.locator("#empty")).toContainText("No expired assets");
  await page.click('nav a[href="#assets"]');
  await expect(page.locator("#heading")).toHaveText("All assets");
  await page.fill("#search", "unknown");
  await expect(page.locator("tbody")).toBeEmpty();
  await page.click("#empty button");
  await expect(page.locator("#search")).toHaveValue("");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.fill("#search", "sample");
  const download = page.waitForEvent("download");
  await page.click("#doc");
  assert.equal((await download).suggestedFilename(), "IT_Asset_Report.docx");

  await assertFails(updateDoc(asset, { expiry_date: "2020-04-01" }));
  await assertFails(
    updateDoc(asset, {
      archived_at: require("firebase/firestore").serverTimestamp(),
    }),
  );
  await assertFails(deleteDoc(asset));
  await assertFails(updateDoc(asset, { asset_number: "unreserved" }));
  await assertFails(updateDoc(asset, { expiry_date: "2026-02-31" }));
  await page.click("td button");
  await page.fill("[name=asset_number]", "IT-002");
  await page.fill("[name=expiry_date]", "2099-01-01");
  await expect(status).toHaveValue("Active");
  await page.click("#editor .primary");
  await expect(page.locator("tbody")).toContainText("IT-002");

  await page.goto(url + "/#dashboard");
  await page.reload();
  await expect(page.locator("tbody tr")).toHaveCount(1);

  for (const width of [1380, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 860 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await preview(String(width));
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.click('#metrics a[href="#active"]');
  await expect(page.locator("#filter")).toHaveValue("Active");
  await expect(page.locator("main")).toBeVisible();
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  await page.click('nav a[href="#expiring"]');
  await expect(page.locator("#empty")).toContainText("No upcoming expiries");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('nav a[href="#assets"]');
  await expect(page.locator("#heading")).toHaveText("All assets");
  await preview("list");
  await page.fill("#search", "IT-002");
  await page.click("td button");
  page.once("dialog", (d) => d.accept());
  await page.click("#archive");
  await expect(page.locator("#toast")).toHaveText("Asset archived");
  await expect(page.locator("tbody")).toBeEmpty();

  await page.click("#add");
  await page.fill("[name=asset_number]", "it-002");
  await page.fill("[name=user_owned]", "Sample");
  await page.fill("[name=expiry_date]", "2099-01-01");
  await page.click("#editor .primary");
  await expect(page.locator("#editor p")).toContainText("already registered");
  await page.click("#cancel");
  await page.click("#logout");
  await expect(page).toHaveTitle("Sign in - IT Asset Tracker");
  await expect(page.locator("#login")).toBeVisible();
});
