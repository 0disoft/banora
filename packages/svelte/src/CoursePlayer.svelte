<script lang="ts">
  import { untrack } from 'svelte';
  import { mountCoursePlayer } from '@0disoft/banora/course-player';
  import type { CoursePlayerOptions } from '@0disoft/banora/course-player';
  let { options }: { options: CoursePlayerOptions } = $props();
  let host: HTMLDivElement;
  $effect(() => {
    const value = options;
    const player = untrack(() => mountCoursePlayer(host, value));
    return () => player.dispose();
  });
</script>
<div bind:this={host}></div>
