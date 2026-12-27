/** The themes that come with bundsh. Palettes of others are under the MIT license, see THIRD-PARTY-NOTICES.md. */
import { FORMAT, readTheme, type Theme } from './format.ts'

const themes: Omit<Theme, 'format' | 'version'>[] = [
  {
    id: 'bundsh', name: 'BunDSH', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#fbf7f0', surface: '#fffdf9', sidebar: '#f4ede1', text: '#2b2118', muted: '#6b5b4c', accent: '#a8481f', focus: '#a8481f' },
      dark: { bg: '#1b1612', surface: '#251e19', sidebar: '#15110e', text: '#f3e9dd', muted: '#b9a896', accent: '#f0a36f', focus: '#f0a36f' },
    },
  },
  {
    id: 'ink', name: 'Ink', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#f6f8fb', surface: '#ffffff', sidebar: '#ebeff6', text: '#16202e', muted: '#516074', accent: '#2456b8' },
      dark: { bg: '#0d131c', surface: '#151d29', sidebar: '#090e15', text: '#e4ebf5', muted: '#98a7bc', accent: '#83b0ff' },
    },
  },
  {
    id: 'high-contrast', name: 'High contrast', author: 'bundsh', license: 'MIT',
    colors: {
      light: { bg: '#ffffff', surface: '#ffffff', sidebar: '#f2f2f2', text: '#000000', muted: '#333333', border: '#000000', accent: '#0037a6', success: '#005c1f', warning: '#6b3f00', danger: '#a30000' },
      dark: { bg: '#000000', surface: '#000000', sidebar: '#0d0d0d', text: '#ffffff', muted: '#d6d6d6', border: '#ffffff', accent: '#ffe14d', success: '#6dff94', warning: '#ffc44d', danger: '#ff9b94' },
    },
  },
  {
    id: 'catppuccin', name: 'Catppuccin', author: 'Catppuccin', license: 'MIT',
    colors: {
      light: { bg: '#eff1f5', surface: '#ffffff', sidebar: '#e6e9ef', text: '#4c4f69', muted: '#5c5f77', border: '#bcc0cc', accent: '#8839ef', success: '#40a02b', warning: '#df8e1d', danger: '#d20f39', 'code-bg': '#e6e9ef' },
      dark: { bg: '#1e1e2e', surface: '#313244', sidebar: '#181825', text: '#cdd6f4', muted: '#a6adc8', border: '#45475a', accent: '#cba6f7', success: '#a6e3a1', warning: '#f9e2af', danger: '#f38ba8', 'code-bg': '#181825' },
    },
    syntax: {
      light: { constant: '#fe640b', string: '#40a02b', comment: '#7c7f93', keyword: '#8839ef', parameter: '#e64553', function: '#1e66f5', 'string-expression': '#40a02b', punctuation: '#7c7f93', link: '#1e66f5' },
      dark: { constant: '#fab387', string: '#a6e3a1', comment: '#9399b2', keyword: '#cba6f7', parameter: '#eba0ac', function: '#89b4fa', 'string-expression': '#a6e3a1', punctuation: '#9399b2', link: '#89b4fa' },
    },
  },
  {
    id: 'rose-pine', name: 'Rosé Pine', author: 'Rosé Pine', license: 'MIT',
    colors: {
      light: { bg: '#faf4ed', surface: '#fffaf3', sidebar: '#f2e9e1', text: '#464261', muted: '#6b6786', accent: '#286983', success: '#286983', warning: '#ea9d34', danger: '#b4637a' },
      dark: { bg: '#191724', surface: '#1f1d2e', 'surface-solid': '#26233a', sidebar: '#16141f', text: '#e0def4', muted: '#908caa', accent: '#ebbcba', success: '#9ccfd8', warning: '#f6c177', danger: '#eb6f92' },
    },
    syntax: {
      light: { constant: '#d7827e', string: '#ea9d34', comment: '#797593', keyword: '#286983', parameter: '#907aa9', function: '#d7827e', 'string-expression': '#ea9d34', punctuation: '#797593', link: '#907aa9' },
      dark: { constant: '#ebbcba', string: '#f6c177', comment: '#908caa', keyword: '#3e8fb0', parameter: '#c4a7e7', function: '#ebbcba', 'string-expression': '#f6c177', punctuation: '#908caa', link: '#c4a7e7' },
    },
  },
  {
    id: 'nord', name: 'Nord', author: 'Sven Greb', license: 'MIT',
    colors: {
      light: { bg: '#eceff4', surface: '#ffffff', sidebar: '#e5e9f0', text: '#2e3440', muted: '#4c566a', border: '#d8dee9', accent: '#3b6186', success: '#4f7038', warning: '#8a6414', danger: '#a5424c' },
      dark: { bg: '#2e3440', surface: '#3b4252', sidebar: '#292e39', text: '#eceff4', muted: '#d8dee9', border: '#4c566a', accent: '#88c0d0', success: '#a3be8c', warning: '#ebcb8b', danger: '#e0868f' },
    },
    syntax: { dark: { constant: '#b48ead', string: '#a3be8c', comment: '#9aa5ba', keyword: '#81a1c1', parameter: '#d8dee9', function: '#88c0d0', 'string-expression': '#ebcb8b', punctuation: '#eceff4', link: '#88c0d0' } },
  },
  {
    id: 'gruvbox', name: 'Gruvbox', author: 'Pavel Pertsev', license: 'MIT',
    colors: {
      light: { bg: '#fbf1c7', surface: '#f9f5d7', sidebar: '#ebdbb2', text: '#3c3836', muted: '#665c54', border: '#d5c4a1', accent: '#af3a03', success: '#79740e', warning: '#b57614', danger: '#9d0006' },
      dark: { bg: '#282828', surface: '#32302f', 'surface-solid': '#3c3836', sidebar: '#1d2021', text: '#ebdbb2', muted: '#bdae93', border: '#504945', accent: '#fe8019', success: '#b8bb26', warning: '#fabd2f', danger: '#fb4934' },
    },
    syntax: {
      light: { constant: '#8f3f71', string: '#79740e', comment: '#7c6f64', keyword: '#9d0006', parameter: '#076678', function: '#427b58', 'string-expression': '#79740e', punctuation: '#665c54', link: '#076678' },
      dark: { constant: '#d3869b', string: '#b8bb26', comment: '#a89984', keyword: '#fb4934', parameter: '#83a598', function: '#8ec07c', 'string-expression': '#b8bb26', punctuation: '#bdae93', link: '#83a598' },
    },
  },
  {
    id: 'solarized', name: 'Solarized', author: 'Ethan Schoonover', license: 'MIT',
    colors: {
      // The text is one step darker, or lighter, than Solarized has it, which is too faint for long reading.
      light: { bg: '#fdf6e3', surface: '#fffbf0', sidebar: '#eee8d5', text: '#3f545b', muted: '#586e75', accent: '#1f6fa8', success: '#859900', warning: '#b58900', danger: '#dc322f' },
      dark: { bg: '#002b36', surface: '#073642', sidebar: '#00242d', text: '#d3dcdc', muted: '#a3b1b1', accent: '#4aa8e8', success: '#a3b51f', warning: '#d0a215', danger: '#f0625f' },
    },
    syntax: {
      light: { constant: '#2aa198', string: '#2aa198', comment: '#768c8c', keyword: '#859900', parameter: '#268bd2', function: '#268bd2', 'string-expression': '#2aa198', punctuation: '#657b83', link: '#6c71c4' },
      dark: { constant: '#2aa198', string: '#2aa198', comment: '#839496', keyword: '#859900', parameter: '#268bd2', function: '#268bd2', 'string-expression': '#2aa198', punctuation: '#93a1a1', link: '#6c71c4' },
    },
  },
]

export const BUILTIN: readonly Theme[] = themes.map(theme => readTheme({ format: FORMAT, version: '1.0.0', ...theme }))
