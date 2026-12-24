<script setup lang="ts">
// Warnings and hints about gaps in the data. The import and the graphs show them alike (ADR-007).
defineProps<{ warnings: string[], hints: string[], warningTitle: string }>()
</script>

<template>
  <div
    v-if="warnings.length > 0 || hints.length > 0"
    class="space-y-4"
  >
    <template
      v-for="notice in [
        { title: warningTitle, items: warnings, color: 'warning' as const, icon: 'i-lucide-triangle-alert' },
        { title: 'Good to know', items: hints, color: 'neutral' as const, icon: 'i-lucide-info' },
      ]"
      :key="notice.color"
    >
      <UAlert
        v-if="notice.items.length > 0"
        :color="notice.color"
        variant="subtle"
        :icon="notice.icon"
        :title="notice.title"
      >
        <template #description>
          <ul class="max-h-48 list-disc space-y-1 overflow-y-auto pl-4">
            <li
              v-for="item in notice.items"
              :key="item"
            >
              {{ item }}
            </li>
          </ul>
        </template>
      </UAlert>
    </template>
  </div>
</template>
