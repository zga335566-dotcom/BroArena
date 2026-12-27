import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { parse } from "../src/model";

test("studio workflow", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto("/");
  const nodes = page.locator(".react-flow__node");
  await expect(nodes).toHaveCount(25);
  await page.waitForTimeout(600);
  await page.screenshot({ path: info.outputPath("studio.png") });
  await page.getByTitle("Новый проект").click();
  await expect(nodes).toHaveCount(1);
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Узел", exact: true }).click();
  await expect(nodes).toHaveCount(2);
  const name = page.getByLabel("Название");
  await name.fill("Искра");
  await name.press("Tab");
  const token = page.locator('[data-id="node_1"].react-flow__node');
  await expect(token).toContainText("Искра");
  const box = (await token.boundingBox())!;
  const drag = async (x: number, y: number, a: number, b: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(a, b, { steps: 20 });
    await page.mouse.up();
  };
  await drag(box.x + 38, box.y + 38, box.x + 125, box.y - 64);
  const from = (await page
    .locator('[data-id="core"] .source:not(.anchor)')
    .boundingBox())!;
  const to = (await token.locator(".target:not(.anchor)").boundingBox())!;
  await drag(
    from.x + from.width / 2,
    from.y + from.height / 2,
    to.x + to.width / 2,
    to.y + to.height / 2,
  );
  await expect(page.locator(".react-flow__edge")).toHaveCount(1, {
    timeout: 3000,
  });
  await token.click();
  await page.getByTitle("Добавить эффект").click();
  await page.getByLabel("Операция").selectOption("unlock");
  await page.getByLabel("ID разблокировки").fill("test_unlock");
  await page.getByLabel("ID разблокировки").blur();
  await page.getByLabel("Необходимые узлы").selectOption("core");
  const pending = page.waitForEvent("download");
  await page.getByText("Сохранить JSON").click();
  const path = await (await pending).path();
  await (await pending).saveAs(info.outputPath("saved.json"));
  const value = parse(await readFile(path, "utf8"));
  expect(value.nodes[1].connections).toEqual(["core"]);
  expect(value.nodes[1].effects[0].target).toBe("test_unlock");
  expect(value.nodes[1].requirements?.required_nodes).toEqual(["core"]);
  expect(value.nodes[1].position.x).not.toBe(48);
  await page.getByTitle("Новый проект").click();
  const input = page.locator("input[type=file]");
  await input.setInputFiles(path);
  await expect(nodes).toHaveCount(2);
  await page.reload();
  await expect(token).toContainText("Искра");
  await input.setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("invalid"),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(nodes).toHaveCount(2);
  expect(errors).toEqual([]);
});
