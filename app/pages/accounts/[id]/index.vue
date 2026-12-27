<script setup lang="ts">
import type { AccountView } from '~/utils/account'

defineProps<AccountView>()
</script>

<template>
  <GraphsAccountGraphs
    v-if="graphs"
    :data="graphs"
    :currency="data.account.currency"
  />
</template>
