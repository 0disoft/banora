import { defineComponent, h, onBeforeUnmount, onMounted, shallowRef, toRaw, watch } from 'vue';
import type { PropType } from 'vue';
import { mountCoursePlayer } from '@0disoft/banora/course-player';
import type { CoursePlayerOptions } from '@0disoft/banora/course-player';

export const CoursePlayer = defineComponent({
  name: 'BanoraCoursePlayer',
  props: { options: { type: Object as PropType<CoursePlayerOptions>, required: true } },
  setup(props) {
    const host = shallowRef<HTMLElement>();
    let player: ReturnType<typeof mountCoursePlayer> | undefined;
    function mount() {
      if (host.value) player = mountCoursePlayer(host.value, toRaw(props.options));
    }
    onMounted(mount);
    watch(() => props.options, mount);
    onBeforeUnmount(() => player?.dispose());
    return () => h('div', { ref: host });
  },
});
