import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter(),
			// SvelteKit's own `enhance` is still an action.
			compilerOptions: { warningFilter: (w) => w.code !== 'action_deprecated' },
			paths: { base: '/raid-tools/raid-planner' },
			csp: {
				mode: 'nonce',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self'],
					// SvelteKit hides its screen-reader page announcer with a style attribute.
					'style-src-attr': ['unsafe-inline'],
					'img-src': ['self', 'blob:', 'data:'],
					'object-src': ['none'],
					'base-uri': ['none'],
					'form-action': ['self'],
					'frame-ancestors': ['none']
				}
			}
		})
	]
});
