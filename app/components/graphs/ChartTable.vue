<script setup lang="ts">
// The numbers of a graph as text, for screen readers, the keyboard and copying.
defineProps<{ columns: string[], rows: string[][] }>()
</script>

<template>
  <details class="text-sm">
    <summary class="cursor-pointer text-muted">
      Show as table
    </summary>
    <table class="mt-2 w-full">
      <thead class="text-muted">
        <tr>
          <th
            v-for="(column, index) in columns"
            :key="column"
            scope="col"
            class="py-1 font-normal"
            :class="index === 0 ? 'text-left' : 'text-right'"
          >
            {{ column }}
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-default tabular-nums">
        <tr
          v-for="(row, rowIndex) in rows"
          :key="rowIndex"
        >
          <td
            v-for="(cell, index) in row"
            :key="index"
            class="py-1"
            :class="index === 0 ? '' : 'text-right'"
          >
            {{ cell }}
          </td>
        </tr>
      </tbody>
    </table>
  </details>
</template>
