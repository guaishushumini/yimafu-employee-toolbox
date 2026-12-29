#define UNICODE
#define _UNICODE
#define INITGUID
#include <windows.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <shellapi.h>
#include <WebView2.h>
#include "resource.h"
#include <string>
#include <vector>

extern "C" const unsigned char g_webview2_loader[];
extern "C" const unsigned int g_webview2_loader_size;
#ifdef YMF_ONLINE_RUNTIME
extern "C" const unsigned char g_webview2_bootstrapper[];
extern "C" const unsigned int g_webview2_bootstrapper_size;
#endif

static const wchar_t *kProduct = L"易码付工作台";
static const wchar_t *kUrl = L"https://yg.payymf.com/";
static HWND g_window = nullptr;
static ICoreWebView2Controller *g_controller = nullptr;
static ICoreWebView2 *g_webview = nullptr;
static HMODULE g_loaderModule = nullptr;

static bool makeDirectory(const std::wstring &path) {
    if (CreateDirectoryW(path.c_str(), nullptr)) return true;
    return GetLastError() == ERROR_ALREADY_EXISTS;
}

static bool writeBytes(const std::wstring &path, const unsigned char *data, unsigned int size) {
    HANDLE file = CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (file == INVALID_HANDLE_VALUE) return false;
    DWORD written = 0;
    bool ok = WriteFile(file, data, size, &written, nullptr) && written == size;
    CloseHandle(file);
    return ok;
}

static bool runProcess(const std::wstring &application, const std::wstring &arguments,
                       const std::wstring &workingDirectory) {
    const std::wstring command = L"\"" + application + L"\" " + arguments;
    std::vector<wchar_t> commandLine(command.begin(), command.end());
    commandLine.push_back(L'\0');
    STARTUPINFOW startup{};
    startup.cb = sizeof(startup);
    PROCESS_INFORMATION process{};
    BOOL created = CreateProcessW(application.c_str(), commandLine.data(), nullptr, nullptr, FALSE,
                                  CREATE_NO_WINDOW, nullptr, workingDirectory.c_str(), &startup, &process);
    if (!created) return false;
    WaitForSingleObject(process.hProcess, INFINITE);
    DWORD exitCode = 1;
    GetExitCodeProcess(process.hProcess, &exitCode);
    CloseHandle(process.hThread);
    CloseHandle(process.hProcess);
    return exitCode == ERROR_SUCCESS || exitCode == ERROR_SUCCESS_REBOOT_REQUIRED;
}

static bool installEvergreenRuntime() {
#ifdef YMF_ONLINE_RUNTIME
    const unsigned char *data = g_webview2_bootstrapper;
    const unsigned int size = g_webview2_bootstrapper_size;
#else
    HMODULE module = GetModuleHandleW(nullptr);
    HRSRC resource = FindResourceW(module, MAKEINTRESOURCEW(IDR_WEBVIEW2_RUNTIME), RT_RCDATA);
    if (!resource) return false;
    HGLOBAL loaded = LoadResource(module, resource);
    const unsigned int size = SizeofResource(module, resource);
    const unsigned char *data = reinterpret_cast<const unsigned char *>(LockResource(loaded));
    if (!loaded || !data || !size) return false;
#endif
    wchar_t tempDirectory[MAX_PATH] = {};
    if (!GetTempPathW(MAX_PATH, tempDirectory)) return false;
    const std::wstring installerPath = std::wstring(tempDirectory) + L"YimafuWebView2RuntimeInstallerX64.exe";
    if (!writeBytes(installerPath, data, size)) return false;
    const bool installed = runProcess(installerPath, L"/silent /install", std::wstring(tempDirectory));
    DeleteFileW(installerPath.c_str());
    return installed;
}

static bool createShortcut(const std::wstring &shortcutPath, const std::wstring &targetPath,
                           const std::wstring &workingDirectory) {
    IShellLinkW *shellLink = nullptr;
    IPersistFile *persistFile = nullptr;
    HRESULT hr = CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER,
                                  IID_IShellLinkW, reinterpret_cast<void **>(&shellLink));
    if (FAILED(hr)) return false;
    hr = shellLink->SetPath(targetPath.c_str());
    if (SUCCEEDED(hr)) hr = shellLink->SetArguments(L"--run");
    if (SUCCEEDED(hr)) hr = shellLink->SetWorkingDirectory(workingDirectory.c_str());
    if (SUCCEEDED(hr)) hr = shellLink->SetDescription(kProduct);
    if (SUCCEEDED(hr)) hr = shellLink->SetIconLocation(targetPath.c_str(), 0);
    if (SUCCEEDED(hr)) hr = shellLink->QueryInterface(IID_IPersistFile, reinterpret_cast<void **>(&persistFile));
    if (SUCCEEDED(hr)) hr = persistFile->Save(shortcutPath.c_str(), TRUE);
    if (persistFile) persistFile->Release();
    shellLink->Release();
    return SUCCEEDED(hr);
}

static void registerApplication(const std::wstring &installDirectory,
                                const std::wstring &targetPath,
                                const std::wstring &uninstallPath) {
    HKEY key = nullptr;
    const wchar_t *subKey = L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\YimafuWorkbench";
    if (RegCreateKeyExW(HKEY_CURRENT_USER, subKey, 0, nullptr, 0, KEY_SET_VALUE, nullptr, &key, nullptr) != ERROR_SUCCESS) return;
    const auto setText = [&](const wchar_t *name, const std::wstring &value) {
        RegSetValueExW(key, name, 0, REG_SZ, reinterpret_cast<const BYTE *>(value.c_str()),
                       static_cast<DWORD>((value.size() + 1) * sizeof(wchar_t)));
    };
    setText(L"DisplayName", kProduct);
    setText(L"Publisher", L"易码付");
    setText(L"InstallLocation", installDirectory);
    setText(L"DisplayIcon", targetPath);
    setText(L"UninstallString", L"\"" + uninstallPath + L"\" --uninstall");
    const DWORD one = 1;
    RegSetValueExW(key, L"NoModify", 0, REG_DWORD, reinterpret_cast<const BYTE *>(&one), sizeof(one));
    RegSetValueExW(key, L"NoRepair", 0, REG_DWORD, reinterpret_cast<const BYTE *>(&one), sizeof(one));
    RegCloseKey(key);
}

static bool uninstall(const std::wstring &installDirectory, const std::wstring &desktopShortcut,
                      const std::wstring &startShortcut) {
    DeleteFileW(desktopShortcut.c_str());
    DeleteFileW(startShortcut.c_str());
    RegDeleteTreeW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\YimafuWorkbench");
    DeleteFileW((installDirectory + L"\\WebView2Loader.dll").c_str());
    DeleteFileW((installDirectory + L"\\YimafuWorkbench.exe").c_str());
    DeleteFileW((installDirectory + L"\\Uninstall.exe").c_str());
    RemoveDirectoryW(installDirectory.c_str());
    MessageBoxW(nullptr, L"易码付工作台已卸载。", kProduct, MB_OK | MB_ICONINFORMATION);
    return true;
}

static void showWebViewError(const wchar_t *text) {
    MessageBoxW(g_window, text, kProduct, MB_OK | MB_ICONERROR);
    if (g_window) PostMessageW(g_window, WM_CLOSE, 0, 0);
}

class ControllerCompletedHandler final : public ICoreWebView2CreateCoreWebView2ControllerCompletedHandler {
    ULONG refs_ = 1;
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **result) override {
        if (!result) return E_POINTER;
        *result = nullptr;
        if (IsEqualIID(riid, IID_IUnknown) || IsEqualIID(riid, IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler)) {
            *result = static_cast<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler *>(this);
            AddRef();
            return S_OK;
        }
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(reinterpret_cast<LONG *>(&refs_)); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG value = InterlockedDecrement(reinterpret_cast<LONG *>(&refs_));
        if (!value) delete this;
        return value;
    }
    HRESULT STDMETHODCALLTYPE Invoke(HRESULT errorCode, ICoreWebView2Controller *result) override {
        if (FAILED(errorCode) || !result) {
            showWebViewError(L"WebView2 窗口创建失败，请更新 Microsoft Edge WebView2 Runtime 后重试。");
            return S_OK;
        }
        g_controller = result;
        g_controller->AddRef();
        if (FAILED(g_controller->get_CoreWebView2(&g_webview)) || !g_webview) {
            showWebViewError(L"工作台内核初始化失败，请更新 Microsoft Edge WebView2 Runtime 后重试。");
            return S_OK;
        }
        RECT bounds{};
        GetClientRect(g_window, &bounds);
        g_controller->put_Bounds(bounds);
        g_webview->Navigate(kUrl);
        return S_OK;
    }
};

class EnvironmentCompletedHandler final : public ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler {
    ULONG refs_ = 1;
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **result) override {
        if (!result) return E_POINTER;
        *result = nullptr;
        if (IsEqualIID(riid, IID_IUnknown) || IsEqualIID(riid, IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler)) {
            *result = static_cast<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler *>(this);
            AddRef();
            return S_OK;
        }
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(reinterpret_cast<LONG *>(&refs_)); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG value = InterlockedDecrement(reinterpret_cast<LONG *>(&refs_));
        if (!value) delete this;
        return value;
    }
    HRESULT STDMETHODCALLTYPE Invoke(HRESULT errorCode, ICoreWebView2Environment *result) override {
        if (FAILED(errorCode) || !result) {
            showWebViewError(L"未检测到 Microsoft Edge WebView2 Runtime，请先安装 WebView2 Runtime 后再打开工作台。");
            return S_OK;
        }
        HRESULT hr = result->CreateCoreWebView2Controller(g_window, new ControllerCompletedHandler());
        if (FAILED(hr)) showWebViewError(L"无法创建工作台窗口，请更新 Microsoft Edge WebView2 Runtime 后重试。");
        return S_OK;
    }
};

static LRESULT CALLBACK windowProcedure(HWND window, UINT message, WPARAM wParam, LPARAM lParam) {
    if (message == WM_SIZE && g_controller) {
        RECT bounds{};
        GetClientRect(window, &bounds);
        g_controller->put_Bounds(bounds);
    } else if (message == WM_DESTROY) {
        PostQuitMessage(0);
    }
    return DefWindowProcW(window, message, wParam, lParam);
}

static bool runEmbedded(const std::wstring &installDirectory) {
    const std::wstring loaderPath = installDirectory + L"\\WebView2Loader.dll";
    g_loaderModule = LoadLibraryW(loaderPath.c_str());
    if (!g_loaderModule) {
        MessageBoxW(nullptr, L"工作台运行组件缺失，请重新运行安装包完成修复。", kProduct, MB_OK | MB_ICONERROR);
        return false;
    }
    using CreateEnvironmentFn = HRESULT(STDAPICALLTYPE *)(PCWSTR, PCWSTR, ICoreWebView2EnvironmentOptions *, ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler *);
    auto createEnvironment = reinterpret_cast<CreateEnvironmentFn>(GetProcAddress(g_loaderModule, "CreateCoreWebView2EnvironmentWithOptions"));
    if (!createEnvironment) {
        MessageBoxW(nullptr, L"工作台运行组件版本不兼容，请重新安装。", kProduct, MB_OK | MB_ICONERROR);
        FreeLibrary(g_loaderModule);
        g_loaderModule = nullptr;
        return false;
    }
    wchar_t className[] = L"YimafuWorkbenchWindow";
    WNDCLASSW windowClass{};
    windowClass.lpfnWndProc = windowProcedure;
    windowClass.hInstance = GetModuleHandleW(nullptr);
    windowClass.lpszClassName = className;
    windowClass.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    RegisterClassW(&windowClass);
    g_window = CreateWindowExW(0, className, kProduct, WS_OVERLAPPEDWINDOW,
                               CW_USEDEFAULT, CW_USEDEFAULT, 1280, 820, nullptr, nullptr,
                               windowClass.hInstance, nullptr);
    if (!g_window) {
        FreeLibrary(g_loaderModule);
        g_loaderModule = nullptr;
        return false;
    }
    ShowWindow(g_window, SW_SHOW);
    UpdateWindow(g_window);
    const std::wstring userData = installDirectory + L"\\User Data";
    makeDirectory(userData);
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    HRESULT hr = createEnvironment(nullptr, userData.c_str(), nullptr, new EnvironmentCompletedHandler());
    if (FAILED(hr)) showWebViewError(L"无法启动工作台内核，请更新 Microsoft Edge WebView2 Runtime 后重试。");
    MSG message{};
    while (GetMessageW(&message, nullptr, 0, 0) > 0) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
    }
    if (g_webview) { g_webview->Release(); g_webview = nullptr; }
    if (g_controller) { g_controller->Release(); g_controller = nullptr; }
    CoUninitialize();
    if (g_loaderModule) { FreeLibrary(g_loaderModule); g_loaderModule = nullptr; }
    g_window = nullptr;
    return true;
}

static bool install(const std::wstring &sourcePath) {
    wchar_t localAppData[MAX_PATH] = {};
    wchar_t desktop[MAX_PATH] = {};
    wchar_t programs[MAX_PATH] = {};
    if (FAILED(SHGetFolderPathW(nullptr, CSIDL_LOCAL_APPDATA, nullptr, SHGFP_TYPE_CURRENT, localAppData)) ||
        FAILED(SHGetFolderPathW(nullptr, CSIDL_DESKTOPDIRECTORY, nullptr, SHGFP_TYPE_CURRENT, desktop)) ||
        FAILED(SHGetFolderPathW(nullptr, CSIDL_PROGRAMS, nullptr, SHGFP_TYPE_CURRENT, programs))) {
        MessageBoxW(nullptr, L"无法找到 Windows 安装目录。", kProduct, MB_OK | MB_ICONERROR);
        return false;
    }
    const std::wstring installDirectory = std::wstring(localAppData) + L"\\Programs\\YimafuWorkbench";
    const std::wstring targetPath = installDirectory + L"\\YimafuWorkbench.exe";
    const std::wstring uninstallPath = installDirectory + L"\\Uninstall.exe";
    const std::wstring desktopShortcut = std::wstring(desktop) + L"\\易码付工作台.lnk";
    const std::wstring startShortcut = std::wstring(programs) + L"\\易码付工作台.lnk";
    if (!makeDirectory(std::wstring(localAppData) + L"\\Programs") || !makeDirectory(installDirectory)) {
        MessageBoxW(nullptr, L"无法创建安装目录，请检查用户目录权限。", kProduct, MB_OK | MB_ICONERROR);
        return false;
    }
    if (!CopyFileW(sourcePath.c_str(), targetPath.c_str(), FALSE) ||
        !CopyFileW(sourcePath.c_str(), uninstallPath.c_str(), FALSE) ||
        !writeBytes(installDirectory + L"\\WebView2Loader.dll", g_webview2_loader, g_webview2_loader_size)) {
        MessageBoxW(nullptr, L"安装文件复制失败，请重试。", kProduct, MB_OK | MB_ICONERROR);
        return false;
    }
    if (!installEvergreenRuntime()) {
        MessageBoxW(nullptr, L"WebView2 Runtime 离线安装失败，安装未完成。", kProduct, MB_OK | MB_ICONERROR);
        return false;
    }
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    const bool desktopOk = createShortcut(desktopShortcut, targetPath, installDirectory);
    const bool startOk = createShortcut(startShortcut, targetPath, installDirectory);
    CoUninitialize();
    registerApplication(installDirectory, targetPath, uninstallPath);
    if (!desktopOk || !startOk) {
        MessageBoxW(nullptr, L"程序已安装，但快捷方式创建不完整。可从安装目录启动。", kProduct, MB_OK | MB_ICONWARNING);
    } else {
        MessageBoxW(nullptr, L"易码付工作台已安装到本机，并创建了桌面和开始菜单快捷方式。", kProduct, MB_OK | MB_ICONINFORMATION);
    }
    ShellExecuteW(nullptr, L"open", targetPath.c_str(), L"--run", installDirectory.c_str(), SW_SHOWNORMAL);
    return true;
}

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR commandLine, int) {
    wchar_t sourceBuffer[32768] = {};
    DWORD length = GetModuleFileNameW(nullptr, sourceBuffer, static_cast<DWORD>(std::size(sourceBuffer)));
    if (!length || length >= std::size(sourceBuffer)) {
        MessageBoxW(nullptr, L"无法定位安装程序。", kProduct, MB_OK | MB_ICONERROR);
        return 1;
    }
    const std::wstring sourcePath(sourceBuffer, length);
    wchar_t localAppData[MAX_PATH] = {};
    wchar_t desktop[MAX_PATH] = {};
    wchar_t programs[MAX_PATH] = {};
    SHGetFolderPathW(nullptr, CSIDL_LOCAL_APPDATA, nullptr, SHGFP_TYPE_CURRENT, localAppData);
    SHGetFolderPathW(nullptr, CSIDL_DESKTOPDIRECTORY, nullptr, SHGFP_TYPE_CURRENT, desktop);
    SHGetFolderPathW(nullptr, CSIDL_PROGRAMS, nullptr, SHGFP_TYPE_CURRENT, programs);
    const std::wstring installDirectory = std::wstring(localAppData) + L"\\Programs\\YimafuWorkbench";
    if (commandLine && wcsstr(commandLine, L"--run")) return runEmbedded(installDirectory) ? 0 : 1;
    if (commandLine && wcsstr(commandLine, L"--uninstall")) {
        return uninstall(installDirectory, std::wstring(desktop) + L"\\易码付工作台.lnk",
                         std::wstring(programs) + L"\\易码付工作台.lnk") ? 0 : 1;
    }
    return install(sourcePath) ? 0 : 1;
}
