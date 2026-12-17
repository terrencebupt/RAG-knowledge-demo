<script setup lang="ts">
defineProps<{ id: string; label: string; error?: string; required?: boolean }>()
</script>
<template>
  <div class="form-field">
    <label :for="id"
      >{{ label }}<span v-if="required" class="field-error" aria-hidden="true"> *</span></label
    >
    <slot
      :attrs="{
        id,
        required,
        'aria-invalid': !!error,
        'aria-describedby': error ? id + '-error' : undefined,
      }"
    />
    <p v-if="error" :id="id + '-error'" class="field-error" role="alert">{{ error }}</p>
  </div>
</template>
<style scoped>
.form-field {
  display: grid;
  gap: 5px;
}
.form-field :deep([aria-invalid='true']) {
  border-color: var(--danger);
}
</style>
