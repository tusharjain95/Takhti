package com.takhti.app;

public class NativeRouteTest {
    public static void main(String[] args){
        assert NativeRoute.check("/api/features","GET").auth==NativeRoute.NONE;
        assert NativeRoute.check("/api/classify","POST").auth==NativeRoute.OWNER;
        assert NativeRoute.check("https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files%28id%29","GET").auth==NativeRoute.GOOGLE;
        assert NativeRoute.check("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id","POST").auth==NativeRoute.GOOGLE;
        assert NativeRoute.check("https://www.googleapis.com/calendar/v3/calendars/abc%40group.calendar.google.com/events","POST").auth==NativeRoute.GOOGLE;
        assert NativeRoute.check("https://www.googleapis.com/calendar/v3/calendars/test/events/abc123","GET").auth==NativeRoute.GOOGLE;
        assert NativeRoute.check("https://www.googleapis.com/calendar/v3/calendars/test/events?maxResults=1","GET").auth==NativeRoute.GOOGLE;
        assert NativeRoute.check("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent","POST").auth==NativeRoute.GEMINI;
        assert NativeRoute.check("https://generativelanguage.googleapis.com/v1beta/models","GET").auth==NativeRoute.GEMINI;
        assert NativeRoute.check("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=x","POST")==null;
        assert NativeRoute.check("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent","GET")==null;
        assert NativeRoute.check("https://www.googleapis.com/calendar/v3/calendars/test/events?maxResults=1&timeMin=x","GET")==null;
        for(String bad:new String[]{"http://www.googleapis.com/drive/v3/files","https://www.googleapis.com.evil.example/drive/v3/files","https://bad@www.googleapis.com/drive/v3/files","https://www.googleapis.com:9000/drive/v3/files","https://www.googleapis.com/drive/v3/files?key=one","https://www.googleapis.com/gmail/v1/users/me","https://generativelanguage.googleapis.com/v1beta/models?key=x","https://www.googleapis.com/drive/v3/files/..%2Fother","https://takhti-pi.vercel.app/api/features?url=other","https://www.googleapis.com/drive/v3/files#anything"}) assert NativeRoute.check(bad,"GET")==null:bad;
        assert NativeRoute.check("/api/owner-session","POST")==null;
        assert NativeRoute.check("https://www.googleapis.com/drive/v3/files/abc?alt=media","DELETE")==null;
        System.out.println("Native network policy: approved paths accepted, alternate hosts, userinfo, ports, unsafe paths and methods rejected.");
    }
}
