<script lang="ts">
  import { refreshAll } from "$app/navigation";
  import { page } from "$app/state";
  import { Button } from "#lib/components/ui/button/index.ts";
  import * as Card from "#lib/components/ui/card/index.ts";
  import "#lib/components/dashboard/dashboard-shell.css";

  let retrying = $state(false);

  function focusHeading(selector: string): void {
    const target = document.querySelector<HTMLElement>(selector);
    target?.focus();
    target?.scrollIntoView({ block: "nearest" });
  }

  async function retry(): Promise<void> {
    if (retrying) return;
    retrying = true;
    try {
      // Retry the current load without reconstructing an unmatched pathname.
      await refreshAll();
      focusHeading(
        "#selected-period-heading, #empty-period-heading, #page-error-heading",
      );
    } catch {
      focusHeading("#page-error-heading");
    } finally {
      retrying = false;
    }
  }
</script>

<svelte:head>
  <title>読み込みに失敗しました | Yosan Flow</title>
</svelte:head>

<main class="dashboard-page">
  <section aria-labelledby="page-error-heading">
    <Card.Root class="gap-4">
      <Card.Header>
        <h1 id="page-error-heading" class="text-2xl font-bold" tabindex="-1">
          読み込みに失敗しました
        </h1>
      </Card.Header>
      <Card.Content class="grid justify-items-start gap-4">
        <p>{page.error?.message ?? "ページを読み込めませんでした。"}</p>
        <Button type="button" aria-disabled={retrying} onclick={retry}>
          再読み込み
        </Button>
      </Card.Content>
    </Card.Root>
  </section>
</main>
