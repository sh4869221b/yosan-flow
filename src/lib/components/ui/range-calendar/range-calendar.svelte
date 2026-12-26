<script lang="ts">
  import { RangeCalendar as RangeCalendarPrimitive } from "bits-ui";
  import { cn } from "#lib/utils.ts";
  import RangeCalendarCell from "./range-calendar-cell.svelte";
  import RangeCalendarDay from "./range-calendar-day.svelte";
  import RangeCalendarGrid from "./range-calendar-grid.svelte";
  import RangeCalendarHeadCell from "./range-calendar-head-cell.svelte";
  import RangeCalendarHeader from "./range-calendar-header.svelte";
  import RangeCalendarHeading from "./range-calendar-heading.svelte";
  import RangeCalendarNavButton from "./range-calendar-nav-button.svelte";

  let {
    ref = $bindable(null),
    value = $bindable(),
    placeholder = $bindable(),
    weekdayFormat = "short",
    class: className,
    locale = "en-US",
    previousLabel = "Previous month",
    nextLabel = "Next month",
    disabled = false,
    ...restProps
  }: Omit<RangeCalendarPrimitive.RootProps, "children" | "child"> & {
    previousLabel?: string;
    nextLabel?: string;
  } = $props();
</script>

<RangeCalendarPrimitive.Root
  bind:ref
  bind:value
  bind:placeholder
  {weekdayFormat}
  {locale}
  {disabled}
  class={cn(
    "group/calendar grid w-full min-w-0 max-w-96 gap-3 [--cell-radius:var(--radius-md)] [--cell-size:max(var(--control-height),2.625rem)]",
    className,
  )}
  {...restProps}
>
  {#snippet children({ months, weekdays })}
    <RangeCalendarHeader>
      <RangeCalendarNavButton
        direction="previous"
        aria-label={previousLabel}
        {disabled}
      />
      <RangeCalendarHeading />
      <RangeCalendarNavButton
        direction="next"
        aria-label={nextLabel}
        {disabled}
      />
    </RangeCalendarHeader>
    {#each months as month (month.value.toString())}
      <RangeCalendarGrid>
        <RangeCalendarPrimitive.GridHead>
          <RangeCalendarPrimitive.GridRow>
            {#each weekdays as weekday, index (index)}
              <RangeCalendarHeadCell>{weekday}</RangeCalendarHeadCell>
            {/each}
          </RangeCalendarPrimitive.GridRow>
        </RangeCalendarPrimitive.GridHead>
        <RangeCalendarPrimitive.GridBody>
          {#each month.weeks as weekDates, weekIndex (`${month.value.toString()}-${weekIndex}`)}
            <RangeCalendarPrimitive.GridRow>
              {#each weekDates as date (date.toString())}
                <RangeCalendarCell {date} month={month.value}>
                  <RangeCalendarDay />
                </RangeCalendarCell>
              {/each}
            </RangeCalendarPrimitive.GridRow>
          {/each}
        </RangeCalendarPrimitive.GridBody>
      </RangeCalendarGrid>
    {/each}
  {/snippet}
</RangeCalendarPrimitive.Root>
