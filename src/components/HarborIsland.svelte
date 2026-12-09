<!-- Phase 1 placeholder: proves Svelte 5 hydrates. Replaced in phase 3. -->
<script lang="ts">
  let clicks: number = $state(0);
</script>

<section>
  <h2>⚓ Harbor (Svelte)</h2>
  <button type="button" onclick={(): number => clicks++}>Clicked {clicks}</button>
</section>
