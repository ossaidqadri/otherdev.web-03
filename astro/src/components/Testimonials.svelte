<script lang="ts">
	import {
		Carousel,
		CarouselContent,
		CarouselItem,
		CarouselNext,
		CarouselPlayToggle,
		CarouselPrevious,
		CarouselViewport,
	} from "@ui-sdk/svelte/carousel";
	import ChevronLeft from "@lucide/svelte/icons/chevron-left";
	import ChevronRight from "@lucide/svelte/icons/chevron-right";
	import Pause from "@lucide/svelte/icons/pause";
	import Play from "@lucide/svelte/icons/play";
	import { buttonVariants } from "@/lib/components/ui/button";

	// Client quotes in one panel, as on the reference's contact page: the quote at 55% width, the name and role under
	// it. A new one every 6s until the visitor takes over; with reduced motion it waits for them.
	let {
		items,
		labels,
	}: {
		items: { quote: string; name: string; role: string; href?: string | undefined }[];
		labels: Record<"name" | "previous" | "next" | "play" | "pause", string | undefined>;
	} = $props();

	const control = buttonVariants({ variant: "ghost", size: "icon", class: "size-12 rounded-full" });
</script>

{#if items.length > 0}
	<Carousel aria-label={labels.name} defaultPlaying loop interval={6000} class="relative rounded-lg bg-surface text-foreground">
		<CarouselViewport class="rounded-lg">
			<CarouselContent>
				{#each items as t, i (i)}
					<CarouselItem aria-label={t.name} class="flex shrink-0 basis-full">
						<svelte:element this={t.href ? "a" : "div"} href={t.href} class="group flex flex-1 flex-col justify-between gap-12 rounded-lg p-6 focus-visible:-outline-offset-2 md:min-h-[26rem] md:gap-6 md:p-12">
							<blockquote class="type-subheading-m md:w-[55%]">{t.quote}</blockquote>
							<p class="type-body-paragraph-m flex flex-col md:w-[55%]">
								<span>{t.name}</span>
								<span class="flex items-center gap-1 opacity-60">
									{t.role}
									{#if t.href}<span aria-hidden="true" class="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5">↗</span>{/if}
								</span>
							</p>
						</svelte:element>
					</CarouselItem>
				{/each}
			</CarouselContent>
		</CarouselViewport>
		{#if items.length > 1}
			<div class="flex gap-1 px-3 pb-3 md:absolute md:end-9 md:bottom-9 md:p-0">
				<CarouselPlayToggle class={control}>
					{#snippet children(state)}
						{#if state.playing}<Pause aria-hidden="true" />{:else}<Play aria-hidden="true" />{/if}
						<span class="sr-only">{state.playing ? labels.pause : labels.play}</span>
					{/snippet}
				</CarouselPlayToggle>
				<CarouselPrevious aria-label={labels.previous} class={control}><ChevronLeft aria-hidden="true" class="rtl:rotate-180" /></CarouselPrevious>
				<CarouselNext aria-label={labels.next} class={control}><ChevronRight aria-hidden="true" class="rtl:rotate-180" /></CarouselNext>
			</div>
		{/if}
	</Carousel>
{/if}
