import Editor,{loader,type OnMount} from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import JSWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';
import declarations from './scriptable-api.txt?raw';

(self as typeof self & {MonacoEnvironment:unknown}).MonacoEnvironment={
  getWorker:(_id:string,label:string)=>label==='javascript'||label==='typescript'?new JSWorker():new EditorWorker()
};
loader.config({monaco});
let configured=false;
const themes = (dark:boolean,oled=false) => oled?'studio-oled':dark?'studio-night':'studio-light';
function configure(m:typeof monaco) {
  if(configured) return;
  configured=true;
  const options=m.typescript.javascriptDefaults;
  options.setCompilerOptions({target:m.typescript.ScriptTarget.ESNext,lib:['lib.es2022.d.ts'],allowNonTsExtensions:true,allowJs:true});
  options.setDiagnosticsOptions({noSemanticValidation:true,noSyntaxValidation:true});
  options.addExtraLib(declarations,'inmemory://scriptable/api.d.ts');
  for(const dark of [false,true]) m.editor.defineTheme(themes(dark),{
    base:dark?'vs-dark':'vs',inherit:true,rules:[
      {token:'comment',foreground:dark?'A0A9B8':'686F69'},
      {token:'keyword',foreground:dark?'B0C7FA':'374C80'},
      {token:'string',foreground:dark?'9CD0B6':'246248'},
      {token:'number',foreground:dark?'E8BA8C':'955328'}
    ],colors:{
      'editor.background':dark?'#1B1D23':'#FDFDFB','editor.foreground':dark?'#ECEDF2':'#222824',
      'editorLineNumber.foreground':dark?'#949EAF':'#747D76',
      'editorLineNumber.activeForeground':dark?'#BECFFF':'#285D49',
      'editor.lineHighlightBackground':dark?'#242935':'#EEF2EF','editor.selectionBackground':dark?'#364871':'#D8E9DF',
      'editorIndentGuide.background1':dark?'#323742':'#E4E8E3','editorCursor.foreground':dark?'#B6CAFF':'#285D49',
      'editorGutter.background':dark?'#1B1D23':'#FDFDFB'
    }
  });
  m.editor.defineTheme(themes(true,true),{base:'vs-dark',inherit:true,rules:[
    {token:'comment',foreground:'A0A9B8'},{token:'keyword',foreground:'B0C7FA'},
    {token:'string',foreground:'9CD0B6'},{token:'number',foreground:'E8BA8C'}
  ],colors:{'editor.background':'#000000','editorGutter.background':'#000000','editor.lineHighlightBackground':'#141820',
    'editorLineNumber.foreground':'#959ca8','editor.foreground':'#edf1f9','editor.selectionBackground':'#364871'}});
  m.languages.registerCompletionItemProvider('javascript',{
    provideCompletionItems(model,position) {
      const {startColumn,endColumn}=model.getWordUntilPosition(position);
      const range=new m.Range(position.lineNumber,startColumn,position.lineNumber,endColumn);
      const snippets=[
        {label:'widget',documentation:'Create a ListWidget and return it to Scriptable.',insertText:'const widget = new ListWidget();\nwidget.addText("${1:Hello}");\nScript.setWidget(widget);\nScript.complete();'},
        {label:'requestjson',documentation:'Fetch structured JSON using the Scriptable Request API.',insertText:'const request = new Request("${1:https://example.com/data.json}");\nconst data = await request.loadJSON();'},
        {label:'widgetstack',documentation:'Add a vertical stack to the current widget.',insertText:'const stack = widget.addStack();\nstack.layoutVertically();\nstack.addText("${1:Text}");'}
      ];
      return {suggestions:snippets.map(item=>({...item,range,kind:m.languages.CompletionItemKind.Snippet,
        insertTextRules:m.languages.CompletionItemInsertTextRule.InsertAsSnippet}))};
    }
  });
}
export type MountedEditor = Parameters<OnMount>[0];
export type MonacoAPI = Parameters<OnMount>[1];
export function CodeEditor({id,value,dark,oled,minimap,onChange,onMount}:{id:string;value:string;dark:boolean;oled?:boolean;minimap?:boolean;onChange:(value:string)=>void;onMount:OnMount}) {
  return <Editor path={'inmemory://project/'+id+'.js'} value={value} language="javascript" theme={themes(dark,oled)}
    beforeMount={configure} onMount={onMount} onChange={(value)=>onChange(value??'')} saveViewState
    options={{fontFamily:'"Cascadia Code", Consolas, monospace',fontSize:13,lineHeight:24,padding:{top:16,bottom:16},
    minimap:{enabled:Boolean(minimap)},fontLigatures:true,scrollBeyondLastLine:false,automaticLayout:true,
    smoothScrolling:true,roundedSelection:true,renderLineHighlight:'all',folding:true,tabSize:2,glyphMargin:false,
    lineNumbersMinChars:3,overviewRulerBorder:false,wordWrap:'on',stickyScroll:{enabled:false}}}
  />;
}
