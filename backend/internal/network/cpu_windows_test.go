package network_test

import "golang.org/x/sys/windows"

func cpuSeconds() float64 {
	var c, e, k, u windows.Filetime
	if err := windows.GetProcessTimes(windows.CurrentProcess(), &c, &e, &k, &u); err != nil {
		panic(err)
	}
	return float64((uint64(k.HighDateTime)<<32)+uint64(k.LowDateTime)+(uint64(u.HighDateTime)<<32)+uint64(u.LowDateTime)) / 1e7
}
