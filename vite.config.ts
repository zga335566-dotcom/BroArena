import {defineConfig} from 'vite';
const local={
 host:'127.0.0.1',port:43127,strictPort:true,
 proxy:{'/api':{target:'http://127.0.0.1:8093',ws:true}}
};
export default defineConfig({
 plugins:[{name:'broarena-go',transformIndexHtml(html){
 return html.replace('<head>','<head><meta name="broarena-protocol" content="2">');
 }}],
 server:local,preview:local,
 build:{rollupOptions:{input:{main:'index.html',editor:'editor.html',worldStoryStudio:'world-story-studio.html'}}}
});
