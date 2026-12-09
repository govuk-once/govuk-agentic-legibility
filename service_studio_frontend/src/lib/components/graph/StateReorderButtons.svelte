<script lang="ts">
	interface Props {
		// How the state is named to a screen reader, such as "step 2: Have a permit?".
		label: string;
		// Stacked fits a row of the list, one arrow above the other. Side by side sits beside the selected state on the
		// graph, each arrow a button of its own.
		layout: 'stacked' | 'side-by-side';
		canMoveUp: boolean;
		canMoveDown: boolean;
		onMoveUp: () => void;
		onMoveDown: () => void;
	}

	let { label, layout, canMoveUp, canMoveDown, onMoveUp, onMoveDown }: Props = $props();
</script>

<!-- The up and down arrows that move a state in the journey, used in the list and beside the selected state on the
	graph. Arrow buttons are used rather than drag handles so moving works the same way with a mouse and a keyboard.
	An arrow that cannot be used is greyed out. The arrow shapes are the Carbon arrow up and arrow down icons. -->
<div class={['state-reorder', `state-reorder--${layout}`]} role="group" aria-label="Move {label}">
	<button
		type="button"
		class="state-reorder__button"
		disabled={!canMoveUp}
		aria-label="Move {label} up"
		onclick={onMoveUp}
	>
		<svg class="state-reorder__icon" viewBox="0 0 32 32" aria-hidden="true">
			<polygon
				points="16 4 6 14 7.41 15.41 15 7.83 15 28 17 28 17 7.83 24.59 15.41 26 14 16 4"
				fill="currentColor"
			/>
		</svg>
	</button>
	<button
		type="button"
		class="state-reorder__button"
		disabled={!canMoveDown}
		aria-label="Move {label} down"
		onclick={onMoveDown}
	>
		<svg class="state-reorder__icon" viewBox="0 0 32 32" aria-hidden="true">
			<polygon
				points="24.59 16.59 17 24.17 17 4 15 4 15 24.17 7.41 16.59 6 18 16 28 26 18 24.59 16.59"
				fill="currentColor"
			/>
		</svg>
	</button>
</div>

<style>
	.state-reorder {
		display: flex;
		flex-shrink: 0;
	}

	.state-reorder__button {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		color: #0b0c0c;
		background-color: #ffffff;
		cursor: pointer;
	}

	.state-reorder__button:disabled {
		color: #b1b4b6;
		cursor: not-allowed;
	}

	/* The GOV.UK focus style, so a keyboard user can see which arrow they are on. */
	.state-reorder__button:focus-visible {
		outline: 3px solid #ffdd00;
		outline-offset: 0;
		box-shadow: inset 0 0 0 2px #0b0c0c;
	}

	.state-reorder__icon {
		width: 16px;
		height: 16px;
	}

	/* In a row of the list the arrows share one outline, one above the other, so they fit the height of the row. */
	.state-reorder--stacked {
		flex-direction: column;
		border: 1px solid #b1b4b6;
	}

	.state-reorder--stacked .state-reorder__button {
		width: 26px;
		height: 21px;
		border: 0;
	}

	.state-reorder--stacked .state-reorder__button:first-child {
		border-bottom: 1px solid #b1b4b6;
	}

	.state-reorder--stacked .state-reorder__icon {
		width: 14px;
		height: 14px;
	}

	/* Beside a state on the graph each arrow is a square button of its own, so it reads clearly over the canvas. */
	.state-reorder--side-by-side {
		gap: 5px;
	}

	.state-reorder--side-by-side .state-reorder__button {
		width: 24px;
		height: 24px;
		border: 1px solid #6f777b;
	}

	.state-reorder--side-by-side .state-reorder__button:disabled {
		border-color: #b1b4b6;
	}
</style>
