package com.takhti.app;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

final class NativeRoute {
    static final String ORIGIN = "https://takhti-pi.vercel.app";
    static final int NONE=0, OWNER=1, GOOGLE=2, GEMINI=3;
    final URI uri;
    final int auth;
    NativeRoute(URI uri,int auth){this.uri=uri;this.auth=auth;}
    static boolean query(URI u,String... allowed) {
        String q=u.getRawQuery();if(q==null)return true;
        if(q.length()>4000)return false;
        Set<String> keys=new HashSet<>(Arrays.asList(allowed));
        try { for(String p:q.split("&",-1)) {if(!p.contains("=")||!keys.remove(URLDecoder.decode(p.substring(0,p.indexOf('=')),"UTF-8")))return false;} }
        catch(Exception e){return false;}
        return true;
    }
    static NativeRoute check(String href,String method) {
        try {
            if(href==null||href.length()>4450||!Arrays.asList("GET","POST").contains(method))return null;
            URI u=URI.create(href.startsWith("/api/")?ORIGIN+href:href);
            if(!"https".equals(u.getScheme())||u.getHost()==null||u.getRawUserInfo()!=null||u.getRawFragment()!=null||(u.getPort()!=-1&&u.getPort()!=443))return null;
            String h=u.getHost(), p=u.getRawPath();
            if(p==null||p.contains("..")||p.toLowerCase(java.util.Locale.ROOT).matches(".*%2f.*|.*%5c.*|.*%2e.*"))return null;
            if("takhti-pi.vercel.app".equals(h)){
                if(p.equals("/api/features")&&method.equals("GET")&&u.getRawQuery()==null)return new NativeRoute(u,NONE);
                if(p.equals("/api/classify")&&method.equals("POST")&&u.getRawQuery()==null)return new NativeRoute(u,OWNER);
                return null;
            }
            if("generativelanguage.googleapis.com".equals(h)){
                if(method.equals("POST")&&p.equals("/v1beta/models/gemini-3.5-flash-lite:generateContent")&&u.getRawQuery()==null)return new NativeRoute(u,GEMINI);
                if(method.equals("GET")&&p.equals("/v1beta/models")&&u.getRawQuery()==null)return new NativeRoute(u,GEMINI);
                return null;
            }
            if(!"www.googleapis.com".equals(h))return null;
            if(method.equals("GET")&&p.equals("/drive/v3/files")&&query(u,"spaces","q","fields","pageSize","pageToken","orderBy"))return new NativeRoute(u,GOOGLE);
            if(method.equals("GET")&&p.matches("/drive/v3/files/[A-Za-z0-9_-]{1,175}")&&"alt=media".equals(u.getRawQuery()))return new NativeRoute(u,GOOGLE);
            if(method.equals("POST")&&p.equals("/upload/drive/v3/files")&&"uploadType=multipart&fields=id".equals(u.getRawQuery()))return new NativeRoute(u,GOOGLE);
            if(method.equals("GET")&&p.matches("/calendar/v3/calendars/[A-Za-z0-9_+%.@-]{1,220}/events")&&query(u,"maxResults"))return new NativeRoute(u,GOOGLE);
            if(u.getRawQuery()!=null)return null;
            if(method.equals("POST")&&p.equals("/calendar/v3/calendars"))return new NativeRoute(u,GOOGLE);
            if(method.equals("POST")&&p.matches("/calendar/v3/calendars/[A-Za-z0-9_+%.@-]{1,220}/events"))return new NativeRoute(u,GOOGLE);
            if(method.equals("GET")&&p.matches("/calendar/v3/calendars/[A-Za-z0-9_+%.@-]{1,220}/events/[0-9a-v]{5,100}"))return new NativeRoute(u,GOOGLE);
        } catch(IllegalArgumentException ignored) {}
        return null;
    }
}
