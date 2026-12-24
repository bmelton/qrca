import { mount } from 'svelte';
import { loadFonts } from './type.ts';
import { packed } from './host.ts';
import App from './App.svelte';

loadFonts(['font-latin', 'font-latin-ext'].map((id) => packed(id).buffer as ArrayBuffer));
mount(App, { target: document.getElementById('app')! });
