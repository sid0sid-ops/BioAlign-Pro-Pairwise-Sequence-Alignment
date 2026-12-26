import js from '@eslint/js';

export default [
    {
        ignores: ['dist/**', 'node_modules/**']
    },
    js.configs.recommended,
    {
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
            globals: {
                window: 'readonly',
                document: 'readonly',
                console: 'readonly',
                navigator: 'readonly',
                alert: 'readonly',
                setTimeout: 'readonly',
                clearTimeout: 'readonly',
                requestAnimationFrame: 'readonly',
                FileReader: 'readonly',
                AbortController: 'readonly',
                URL: 'readonly',
                URLSearchParams: 'readonly',
                Event: 'readonly',
                Blob: 'readonly',
                Worker: 'readonly',
                Plotly: 'readonly',
                d3: 'readonly',
                fetch: 'readonly',
                Math: 'readonly',
                Date: 'readonly',
                self: 'readonly',
                postMessage: 'readonly',
                addEventListener: 'readonly',
                removeEventListener: 'readonly',
                process: 'readonly'
            }
        },
        rules: {
            'no-unused-vars': 'warn',
            'no-undef': 'error',
            'no-useless-assignment': 'warn',
            'semi': ['error', 'always'],
            'quotes': 'off'
        }
    },
    {
        files: ['tailwind.config.js'],
        languageOptions: {
            sourceType: 'commonjs',
            globals: {
                module: 'readonly',
                require: 'readonly'
            }
        }
    }
];
