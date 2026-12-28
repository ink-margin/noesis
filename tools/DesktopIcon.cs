using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
using System.Runtime.InteropServices;

internal static class DesktopIcon {
    const string Caption = "Noesis · 原版图标";
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern void SHChangeNotify(int eventId, uint flags, string item, IntPtr item2);
    static bool Same(string a, string b) {
        return string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
    }
    static void Apply(string link) {
        string desktop=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        if (string.IsNullOrEmpty(link) || !File.Exists(link) || !Same(Path.GetExtension(link),".lnk") ||
            !Same(Path.GetDirectoryName(Path.GetFullPath(link)),desktop) ||
            (File.GetAttributes(link)&FileAttributes.ReparsePoint)!=0)
            throw new IOException("请选择自己桌面上的 Noesis 快捷方式（.lnk）。");
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
        dynamic shortcut=shell.CreateShortcut(link);
        string target=shortcut.TargetPath;
        if (!Same(Path.GetFileName(target),"Noesis.exe") || !File.Exists(target))
            throw new IOException("该快捷方式未指向可用的 Noesis.exe，没有修改。");
        if (MessageBox.Show("为这个快捷方式更换图标？\n\n"+link+"\n"+target+
            "\n\n将备份原快捷方式并保持原启动目标。此操作不会升级程序。",Caption,
            MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) return;
        string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Noesis","Icons");
        Directory.CreateDirectory(folder);
        string ico=Path.Combine(folder,"Noesis-Original.ico");
        byte[] data;
        using(var res=Assembly.GetExecutingAssembly().GetManifestResourceStream("Noesis.ico"))
        using(var buf=new MemoryStream()) { res.CopyTo(buf); data=buf.ToArray(); }
        if(File.Exists(ico)&&!File.ReadAllBytes(ico).SequenceEqual(data))
            ico=Path.Combine(folder,"Noesis-Original-"+Guid.NewGuid().ToString("N")+".ico");
        if(!File.Exists(ico))using(var f=new FileStream(ico,FileMode.CreateNew,FileAccess.Write,FileShare.None))
            f.Write(data,0,data.Length);
        string backup=Path.Combine(folder,Path.GetFileNameWithoutExtension(link)+"-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+".lnk");
        File.Copy(link,backup,false);
        try {
            shortcut.IconLocation=ico+",0";
            shortcut.Save();
            dynamic check=shell.CreateShortcut(link);
            string path=check.IconLocation;
            if (!Same(target,(string)check.TargetPath) || !Same(SplitAtIconIndex(path),ico))
                throw new IOException("图标核对失败。");
        } catch (Exception e) {
            File.Copy(backup,link,true);
            throw new IOException(e.Message+" 已还原快捷方式。");
        }
        SHChangeNotify(0x00002000,5,link,IntPtr.Zero);
        MessageBox.Show("新图标已保存。必要时在桌面按 F5 刷新。\n\n原快捷方式备份在\n"+backup,Caption);
    }
    static string SplitAtIconIndex(string value) {
        int pos=value.LastIndexOf(',');
        return (pos<0?value:value.Substring(0,pos)).Trim().Trim('"');
    }
    [STAThread] static int Main(string[] args) {
        try {
            Application.EnableVisualStyles();
            if(args.Length==1)Apply(args[0]);
            else using(var d=new OpenFileDialog()){
                d.InitialDirectory=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                d.Title="选择桌面上的 Noesis 快捷方式";
                d.DereferenceLinks=false; d.CheckFileExists=true;d.Multiselect=false;
                d.Filter="快捷方式 (*.lnk)|*.lnk";
                if(d.ShowDialog()==DialogResult.OK) Apply(d.FileName);
            }
            return 0;
        } catch(Exception e) { MessageBox.Show(e.Message,Caption,MessageBoxButtons.OK,MessageBoxIcon.Warning);return 1; }
    }
}
