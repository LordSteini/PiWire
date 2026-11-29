const rcedit=require('rcedit');
const [executable,icon,version]=process.argv.slice(2);
rcedit(executable,{'icon':icon,'file-version':version,'product-version':version,'version-string':{ProductName:'PiWire',FileDescription:'PiWire GPIO Editor and Simulator',CompanyName:'PiWire',OriginalFilename:'PiWire.exe'},'requested-execution-level':'asInvoker'}).catch(error=>{console.error(error);process.exitCode=1;});
