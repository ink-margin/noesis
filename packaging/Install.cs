using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;
using System.Diagnostics;
using Microsoft.Win32;
[assembly: AssemblyTitle("Noesis 0.10.0")]
[assembly: AssemblyProduct("Noesis")]
[assembly: AssemblyVersion("0.10.0.0")]
[assembly: AssemblyFileVersion("0.10.0.0")]

internal static class Setup {
    const string Product = "Noesis 0.10.0";
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\studio.noesis.notes.0100";
    const string Stamp = "Noesis-0100.install";
    static readonly string[] Payload = {"Noesis.exe", "WebView2Loader.dll", "README.txt", "THIRD-PARTY-NOTICES.txt"};
    static readonly string Self = Assembly.GetExecutingAssembly().Location;
    static readonly string Desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
    static readonly string Programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
    static string Link(string folder) {return Path.Combine(folder, Product + ".lnk");}
    static string ProgramPath(string dir) {return Path.Combine(dir, "Noesis.exe");}
    static string Uninstaller(string dir) {return Path.Combine(dir, "Uninstall.exe");}
    static bool Same(string a,string b) {return String.Equals(a,b,StringComparison.OrdinalIgnoreCase);}
    static string Hash(string p) {
        using(var h=SHA256.Create()) using(var s=File.OpenRead(p))
            return BitConverter.ToString(h.ComputeHash(s)).Replace("-","").ToLowerInvariant();
    }
    static string Installed() {
        using (var k = Registry.CurrentUser.OpenSubKey(Key)) {
            string path = k == null ? null : k.GetValue("InstallLocation") as string;
            return String.IsNullOrEmpty(path) ? null : Path.GetFullPath(path);
        }
    }
    static bool Ours(string dir) {
        if(String.IsNullOrEmpty(dir)) return false;
        string p = Path.Combine(dir,Stamp);
        return File.Exists(p) && File.ReadAllText(p)==Product;
    }
    static void CheckPayload(string dir) {
        for(int i=0;i<Payload.Length;i++) {
            string p = Path.Combine(dir,Payload[i]);
            if(File.Exists(p) && Hash(p)!=Expected.Hashes[i])
                throw new IOException("文件已改变，为保留原件已停止操作。\n" + p);
        }
    }
    static dynamic Shortcut(string folder) {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
        return shell.CreateShortcut(Link(folder));
    }
    static void RemoveShortcut(string folder,string dir) {
        if(!String.IsNullOrEmpty(folder) && File.Exists(Link(folder)) && Same((string)Shortcut(folder).TargetPath,ProgramPath(dir)))
            File.Delete(Link(folder));
    }
    static void RemoveFiles(string dir,string worker) {
        if(!Ours(dir)) throw new IOException("未找到本版本的安装标记，已停止。");
        CheckPayload(dir);
        if(File.Exists(Uninstaller(dir)) && Hash(worker)!=Hash(Uninstaller(dir)))
            throw new IOException("卸载程序不一致，已停止。");
        foreach(string name in Payload) File.Delete(Path.Combine(dir,name));
        File.Delete(Uninstaller(dir));
        File.Delete(Path.Combine(dir,Stamp));
        if(Directory.GetFileSystemEntries(dir).Length==0) Directory.Delete(dir,false);
    }
#if REMOVE
    static void Uninstall() {
        string dir=Installed();
        if(!Ours(dir)) throw new IOException("请在系统的“已安装的应用”中选择有效的 Noesis 0.10.0 版本。");
        if(Same(Self,Uninstaller(dir))) {
            string copy=Path.Combine(Path.GetTempPath(),"Noesis-0100-"+Guid.NewGuid().ToString("N")+".exe");
            File.Copy(Self,copy,false);
            if(Hash(Self)!=Hash(copy)) throw new IOException("无法核对临时卸载程序。");
            Process.Start(new ProcessStartInfo(copy){UseShellExecute=false,WorkingDirectory=Path.GetTempPath()});
            return;
        }
        if(MessageBox.Show("请先关闭 Noesis 0.10.0。\n\n仅卸载以下目录中的本版程序，保留笔记和工作区。\n"+dir+"\n\n确认卸载？",Product,MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) return;
        if(!Same(dir,Installed())) throw new IOException("安装位置已改变。");
        CheckPayload(dir);
        RemoveShortcut(Desktop,dir); RemoveShortcut(Programs,dir);
        RemoveFiles(dir,Self);
        Registry.CurrentUser.DeleteSubKey(Key,false);
        MessageBox.Show("卸载完成。已保留工作区和笔记。",Product);
    }
#else
    static string Validate(string path) {
        if(String.IsNullOrWhiteSpace(path)||!Path.IsPathRooted(path.Trim())||path.Trim().Length < 4 || path.Trim()[1]!=':'||path.Trim()[2]!='\\')
            throw new IOException("请填写完整的本地安装路径。");
        string dir=Path.GetFullPath(path.Trim()).TrimEnd('\\');
        if(dir.Length<=3||dir.Length>196 || dir.IndexOfAny(new[]{'*','?','"'})>=0)
            throw new IOException("请选择较短的独立程序目录。");
        for(var d=new DirectoryInfo(dir);d!=null;d=d.Parent) {
            if(Directory.Exists(Path.Combine(d.FullName,".noesis"))||Same(d.Name,".noesis") || File.Exists(Path.Combine(d.FullName,"NoesisLauncher.exe")))
                throw new IOException("请选择笔记工作区和旧版程序以外的位置。");
        }
        if(File.Exists(dir)||(Directory.Exists(dir)&&Directory.GetFileSystemEntries(dir).Length!=0))
            throw new IOException("该位置已有其他文件。请选择独立的空目录。");
        return dir;
    }
    static void Extract(string dir) {
        dir=Validate(dir);
        Directory.CreateDirectory(dir);
        var written=new System.Collections.Generic.List<string>();
        try {
            foreach(string name in new[]{"Noesis.exe","WebView2Loader.dll","README.txt","THIRD-PARTY-NOTICES.txt","Uninstall.exe"}) {
                string p=Path.Combine(dir,name);
                using(var src=Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
                using(var dst=new FileStream(p,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                    written.Add(p);
                    src.CopyTo(dst);
                }
            }
            CheckPayload(dir);
            if(Hash(Uninstaller(dir))!=Expected.UninstallerHash) throw new IOException("卸载程序校验失败。");
            using(var f=new FileStream(Path.Combine(dir,Stamp),FileMode.CreateNew,FileAccess.Write,FileShare.None))
            using(var w=new StreamWriter(f)) {written.Add(Path.Combine(dir,Stamp)); w.Write(Product);}
        } catch {
            foreach(string p in written) try {File.Delete(p);} catch(IOException) {}
            throw;
        }
    }
    static void CreateShortcut(string folder,string dir) {
        if(String.IsNullOrEmpty(folder) || File.Exists(Link(folder))) return;
        Directory.CreateDirectory(folder);
        dynamic s=Shortcut(folder);
        s.TargetPath=ProgramPath(dir);s.WorkingDirectory=dir;s.Description=Product;s.IconLocation=ProgramPath(dir)+",0";s.Save();
    }
    static void Install(string input,bool shortcut) {
        string dir=Validate(input);
        if(Ours(Installed())) throw new IOException("已安装本版本。请先在 Windows 设置中卸载旧的 0.10.0。");
        Extract(dir);
        try {
            using(var k=Registry.CurrentUser.CreateSubKey(Key)) {
                k.SetValue("DisplayName",Product);k.SetValue("DisplayVersion","0.10.0");
                k.SetValue("InstallLocation",dir);k.SetValue("DisplayIcon",ProgramPath(dir));
                k.SetValue("UninstallString","\""+Uninstaller(dir)+"\"");
                k.SetValue("NoModify",1);k.SetValue("NoRepair",1);
            }
        } catch {RemoveFiles(dir,Uninstaller(dir));throw;}
        try {CreateShortcut(Programs,dir);if(shortcut)CreateShortcut(Desktop,dir);}
        catch(Exception e){MessageBox.Show("安装完成。快捷方式未全部创建。\n"+e.Message+"\n"+ProgramPath(dir),Product);return;}
        MessageBox.Show("安装完成。\n"+ProgramPath(dir)+"\n\n请关闭旧版后再打开本版。",Product);
    }
    static void Window() {
        using(var f=new Form()) {
            f.Text="安装 "+Product; f.Font=new Font("Microsoft YaHei UI",9F);
            f.AutoScaleDimensions=new SizeF(96F,96F); f.AutoScaleMode=AutoScaleMode.Dpi;
            f.ClientSize=new Size(592,325); f.StartPosition=FormStartPosition.CenterScreen;
            f.FormBorderStyle=FormBorderStyle.FixedDialog;f.MinimizeBox=false;f.MaximizeBox=false;
            f.BackColor=Color.FromArgb(247,249,248); f.ForeColor=Color.FromArgb(39,62,57);
            f.Icon=Icon.ExtractAssociatedIcon(Self);
            var title=new Label{Text="Noesis   ·   思想漫游",Font=new Font(f.Font.FontFamily,18F),AutoSize=true,Left=26,Top=21};
            var detail=new Label{Text="0.10.0    /    Windows x64    /    需要 WebView2 运行时\n\n请在旧版导出 JSON 备份并关闭旧版。安装到空目录，保留原程序和笔记。",AutoSize=false,Width=542,Height=74,Left=30,Top=68};
            var info=new Label{Text="程序目录",AutoSize=true,Left=30,Top=148};
            var path=new TextBox {Text=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Programs\Noesis-0.10.0"),Left=32,Top=176,Width=437};
            var browse=new Button{Text="浏览…",Left=480,Top=173,Width=80,Height=30};
            var desktop=new CheckBox{Text="创建桌面快捷方式",Checked=true,AutoSize=true,Left=32,Top=216};
            var go=new Button{Text="安装",Left=365,Top=263,Width=97,Height=36,FlatStyle=FlatStyle.Flat,ForeColor=Color.White,BackColor=Color.FromArgb(40,91,80)};
            var cancel=new Button{Text="取消",Left=472,Top=263,Width=88,Height=36,DialogResult=DialogResult.Cancel};
            browse.Click+=delegate{using(var b=new FolderBrowserDialog{Description="选择独立的空目录，或新建文件夹"}){if(b.ShowDialog(f)==DialogResult.OK)path.Text=b.SelectedPath;}};
            go.Click+=delegate {go.Enabled=false;try{Install(path.Text,desktop.Checked);f.Close();}catch(Exception e){MessageBox.Show(e.Message,Product);go.Enabled=true;}};
            f.Controls.AddRange(new Control[]{title,detail,info,path,browse,desktop,go,cancel}); f.AcceptButton=go; f.CancelButton=cancel;
            Application.Run(f);
        }
    }
#endif
    [STAThread] static int Main(string[] args) {
#if TEST
        string temp=Path.Combine(Path.GetTempPath(),"Noesis-QA-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        string dir=Path.Combine(temp,"中文 路径");
        Extract(dir);
        if(!Ours(dir))throw new Exception("Stamp missing");
        bool rejected=false;
        try{Extract(dir);}catch(IOException){rejected=true;}
        if(!rejected)throw new Exception("Reused directory");
        File.WriteAllText(Path.Combine(dir,"untouched.md"),"keep");
        File.AppendAllText(Path.Combine(dir,"README.txt"),"changed");
        rejected=false;
        try{RemoveFiles(dir,Uninstaller(dir));}catch(IOException){rejected=true;}
        if(!rejected||!File.Exists(ProgramPath(dir)))throw new Exception("Modified file check");
        string readme=Path.Combine(dir,"README.txt");
        using(var data=Assembly.GetExecutingAssembly().GetManifestResourceStream("README.txt"))
        using(var dst=File.Create(readme))data.CopyTo(dst);
        RemoveFiles(dir,Uninstaller(dir));
        if(File.ReadAllText(Path.Combine(dir,"untouched.md"))!="keep"||Directory.GetFileSystemEntries(dir).Length!=1)throw new Exception("Unmanaged file");
        File.Delete(Path.Combine(dir,"untouched.md")); Directory.Delete(dir,false);
        Directory.CreateDirectory(Path.Combine(temp,".noesis"));
        rejected=false;try{Extract(dir);}catch(IOException){rejected=true;}
        if(!rejected)throw new Exception("Workspace protection");
        Directory.Delete(Path.Combine(temp,".noesis"),false);
        Directory.Delete(temp,false);
        Console.WriteLine("OK setup file tests (Unicode, occupied path, modified file, unrelated file, workspace protection)");
        return 0;
#else
        try {
            Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
#if REMOVE
            Uninstall();
#else
            Window();
#endif
            return 0;
        } catch(Exception e) {MessageBox.Show(e.Message,Product,MessageBoxButtons.OK,MessageBoxIcon.Warning);return 1;}
#endif
    }
}
