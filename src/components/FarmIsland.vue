<!-- Phase 1 placeholder: proves Vue hydrates. Replaced in phase 3. -->
<script setup lang="ts">
import { ref } from 'vue';
import type { Ref } from 'vue';

const clicks: Ref<number> = ref(0);
</script>

<template>
  <section>
    <h2>🥥 Farm (Vue)</h2>
    <button type="button" @click="clicks++">Clicked {{ clicks }}</button>
  </section>
</template>
