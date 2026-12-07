"""Recorder'ni oynasiz ishga tushiradi va kuzatib turadi (Windows Task Scheduler uchun).

- `python -u recorder.py run` ni konsol oynasisiz ishga tushiradi;
- chiqishini `data/logs/recorder.log` ga yozadi (5 MB dan oshsa `recorder.1.log` ga suriladi);
- recorder tugasa (masalan, tizimga kirganda tarmoq hali tayyor emas) — kutib qayta ishga
  tushiradi: ketma-ket yiqilsa kutish 10 s dan 5 daqiqagacha oshadi;
- shu jarayon to'xtatilsa (Task Scheduler "End"), recorder ham birga to'xtaydi (Job Object).

Ishga tushirish: `pythonw recorder-service.pyw` — administrator huquqi bilan (raw socket uchun).
O'rnatish: `install-autostart.ps1`.
"""

import ctypes
import os
import subprocess
import sys
import time
from ctypes import wintypes

HERE = os.path.dirname(os.path.abspath(__file__))
LOG_DIR = os.path.join(HERE, 'data', 'logs')
LOG = os.path.join(LOG_DIR, 'recorder.log')
OLD_LOG = os.path.join(LOG_DIR, 'recorder.1.log')
MAX_LOG = 5 * 1024 * 1024
CREATE_NO_WINDOW = 0x08000000


# ---------------------------------------------------------------- Job Object: ota jarayon bilan birga o'lish

class _IoCounters(ctypes.Structure):
    _fields_ = [(n, ctypes.c_ulonglong) for n in (
        'ReadOperationCount', 'WriteOperationCount', 'OtherOperationCount',
        'ReadTransferCount', 'WriteTransferCount', 'OtherTransferCount')]


class _BasicLimits(ctypes.Structure):
    _fields_ = [
        ('PerProcessUserTimeLimit', ctypes.c_int64),
        ('PerJobUserTimeLimit', ctypes.c_int64),
        ('LimitFlags', wintypes.DWORD),
        ('MinimumWorkingSetSize', ctypes.c_size_t),
        ('MaximumWorkingSetSize', ctypes.c_size_t),
        ('ActiveProcessLimit', wintypes.DWORD),
        ('Affinity', ctypes.c_size_t),
        ('PriorityClass', wintypes.DWORD),
        ('SchedulingClass', wintypes.DWORD),
    ]


class _ExtendedLimits(ctypes.Structure):
    _fields_ = [
        ('BasicLimitInformation', _BasicLimits),
        ('IoInfo', _IoCounters),
        ('ProcessMemoryLimit', ctypes.c_size_t),
        ('JobMemoryLimit', ctypes.c_size_t),
        ('PeakProcessMemoryUsed', ctypes.c_size_t),
        ('PeakJobMemoryUsed', ctypes.c_size_t),
    ]


def _kill_on_close_job():
    """Handle yopilganda (shu jarayon tugaganda) ichidagi jarayonlarni o'ldiradigan Job Object."""
    k = ctypes.WinDLL('kernel32', use_last_error=True)
    k.CreateJobObjectW.restype = wintypes.HANDLE
    k.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    k.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    job = k.CreateJobObjectW(None, None)
    if not job:
        return None, k
    info = _ExtendedLimits()
    info.BasicLimitInformation.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    k.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info))  # ExtendedLimitInformation
    return job, k


# ---------------------------------------------------------------- log

class Log:
    def __init__(self):
        os.makedirs(LOG_DIR, exist_ok=True)
        self.f = open(LOG, 'a', encoding='utf-8')

    def write(self, line: str):
        self.f.write(line if line.endswith('\n') else line + '\n')
        self.f.flush()
        if self.f.tell() > MAX_LOG:
            self.f.close()
            os.replace(LOG, OLD_LOG)
            self.f = open(LOG, 'a', encoding='utf-8')

    def service(self, msg: str):
        self.write(f'[{time.strftime("%Y-%m-%d %H:%M:%S")}] [service] {msg}')


def python_exe() -> str:
    """pythonw.exe yonidagi python.exe — recorder konsol dasturi, lekin oynasiz ishga tushiriladi."""
    d, name = os.path.split(sys.executable)
    if name.lower() == 'pythonw.exe' and os.path.exists(os.path.join(d, 'python.exe')):
        return os.path.join(d, 'python.exe')
    return sys.executable


def main():
    log = Log()
    job, k = _kill_on_close_job()
    env = dict(os.environ, PYTHONIOENCODING='utf-8', PYTHONUNBUFFERED='1')
    delay = 10
    while True:
        started = time.time()
        log.service('recorder ishga tushirilmoqda')
        try:
            proc = subprocess.Popen(
                [python_exe(), '-u', 'recorder.py', 'run'], cwd=HERE, env=env,
                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                creationflags=CREATE_NO_WINDOW, encoding='utf-8', errors='replace')
            if job:
                k.AssignProcessToJobObject(job, int(proc._handle))
            for line in proc.stdout:
                log.write(line)
            code = proc.wait()
        except Exception as e:  # noqa: BLE001 — xizmat o'lmasligi kerak
            code = f'xato: {e!r}'
        # Uzoq ishlagan bo'lsa — tez qayta ishga tushirish; ketma-ket yiqilsa — kutish oshadi
        delay = 10 if time.time() - started > 600 else min(delay * 2, 300)
        log.service(f'recorder to\'xtadi (kod {code}); {delay} s dan keyin qayta ishga tushiriladi')
        time.sleep(delay)


if __name__ == '__main__':
    main()
